import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CUENTAS_AUTOMATICAS } from '@octupus/dominio';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { asientos, cierresContables, cuentas, cuentasAutomaticas } from '../../db/esquema';
import { ContabilidadService } from './contabilidad.service';
import { CopiaApplysysService } from './copia-applysys.service';
import { tipoDeCodigo } from './plan-base';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const rango = z.object({ desde: fecha.default('2000-01-01'), hasta: fecha.default('2999-12-31') });
const esquemaCuenta = z.object({
  codigo: z.string().trim().regex(/^[1-5](\.\d{1,3})*$/, 'Código como 5.2.10 (empieza por 1 a 5)'),
  nombre: z.string().trim().min(2),
  imputable: z.boolean().default(true),
  rubroGestion: z.string().trim().optional().nullable(),
  activo: z.boolean().default(true),
});
const esquemaAsiento = z.object({
  fecha,
  descripcion: z.string().trim().min(3),
  lineas: z.array(z.object({ cuentaId: z.string().uuid(), debe: z.coerce.number().min(0).default(0), haber: z.coerce.number().min(0).default(0), detalle: z.string().trim().optional().nullable() })).min(2).max(200),
});

const esquemaCopia = z.object({
  plan: z.array(z.object({ codigo: z.coerce.string().min(1), nombre: z.string().min(1), imputable: z.boolean() })).max(3000).optional(),
  clientes: z.array(z.object({ razonSocial: z.string().min(1), nombre: z.string().nullish(), cuit: z.string().nullish(), razonSocialLegal: z.string().nullish() })).max(500).optional(),
  saldosIniciales: z
    .object({
      clientes: z.array(z.object({ razonSocial: z.string().min(1), importe: z.coerce.number().finite() })).max(1000).optional(),
      proveedores: z.array(z.object({ razonSocial: z.string().min(1), importe: z.coerce.number().finite() })).max(2000).optional(),
    })
    .optional(),
  aPagarHoy: z.array(z.object({ razonSocial: z.string().min(1), importe: z.coerce.number().finite() })).max(5000).optional(),
  proveedoresCartera: z
    .array(
      z.object({
        razonSocial: z.string().min(1),
        razonSocialLegal: z.string().nullish(),
        cuit: z.string().regex(/^\d{2}-\d{8}-\d$/).nullish(),
        condicionIva: z.enum(['Responsable inscripto', 'Monotributo', 'Exento', 'Proveedor del exterior']).nullish(),
        plazoPagoDias: z.number().int().min(0).max(365).nullish(),
        inscriptoGanancias: z.boolean().nullish(),
        email: z.string().email().nullish(),
      }),
    )
    .max(3000)
    .optional(),
});

@ApiTags('Contabilidad')
@Controller('contabilidad')
export class ContabilidadController {
  constructor(
    private readonly dbs: DbService,
    private readonly conta: ContabilidadService,
    private readonly copia: CopiaApplysysService,
  ) {}

  /** La contabilidad es siempre de una sociedad: se toma del selector. */
  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha: la contabilidad es de cada sociedad');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  // ── Plan de cuentas ──
  @Get('cuentas')
  @RequierePermiso('contabilidad:ver')
  async listarCuentas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'contabilidad:ver');
    const filas = await this.dbs.db.select().from(cuentas).where(eq(cuentas.sociedadId, s));
    return filas.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  }

  @Post('cuentas')
  @RequierePermiso('contabilidad:editar')
  async crearCuenta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaCuenta)) b: z.infer<typeof esquemaCuenta>) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    const [c] = await this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [repetida] = await tx.select().from(cuentas).where(and(eq(cuentas.sociedadId, s), eq(cuentas.codigo, b.codigo)));
      if (repetida) throw new BadRequestException(`Ya existe la cuenta ${b.codigo}`);
      return tx.insert(cuentas).values({ ...b, sociedadId: s, tipo: tipoDeCodigo(b.codigo) }).returning();
    });
    return c;
  }

  @Patch('cuentas/:id')
  @RequierePermiso('contabilidad:editar')
  async editarCuenta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaCuenta.omit({ codigo: true }).partial())) b: Partial<z.infer<typeof esquemaCuenta>>) {
    const [c] = await this.dbs.db.select().from(cuentas).where(eq(cuentas.id, id));
    if (!c) throw new NotFoundException('Cuenta inexistente');
    if (!tienePermiso(u, 'contabilidad:editar', c.sociedadId)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(cuentas).set(b).where(eq(cuentas.id, id)).returning());
    return r;
  }

  @Get('cuentas-automaticas')
  @RequierePermiso('contabilidad:ver')
  async automaticas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'contabilidad:ver');
    const filas = await this.dbs.db.select().from(cuentasAutomaticas).where(eq(cuentasAutomaticas.sociedadId, s));
    return Object.entries(CUENTAS_AUTOMATICAS).map(([clave, nombre]) => ({ clave, nombre, cuentaId: filas.find((f) => f.clave === clave)?.cuentaId ?? null }));
  }

  @Put('cuentas-automaticas/:clave')
  @RequierePermiso('contabilidad:aprobar')
  async fijarAutomatica(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Param('clave') clave: string, @Body(new ValidarZod(z.object({ cuentaId: z.string().uuid() }))) b: { cuentaId: string }) {
    const s = this.sociedad(u, soc, 'contabilidad:aprobar');
    if (!(clave in CUENTAS_AUTOMATICAS)) throw new BadRequestException('Clave desconocida');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [c] = await tx.select().from(cuentas).where(eq(cuentas.id, b.cuentaId));
      if (!c || c.sociedadId !== s || !c.imputable) throw new BadRequestException('Elegí una cuenta imputable de esta sociedad');
      const [ya] = await tx.select().from(cuentasAutomaticas).where(and(eq(cuentasAutomaticas.sociedadId, s), eq(cuentasAutomaticas.clave, clave)));
      if (ya) await tx.update(cuentasAutomaticas).set({ cuentaId: b.cuentaId }).where(eq(cuentasAutomaticas.id, ya.id));
      else await tx.insert(cuentasAutomaticas).values({ sociedadId: s, clave, cuentaId: b.cuentaId });
      return { ok: true };
    });
  }

  // ── Asientos ──
  @Get('diario')
  @RequierePermiso('contabilidad:ver')
  diario(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    return this.conta.diario(this.sociedad(u, soc, 'contabilidad:ver'), r.desde, r.hasta);
  }

  @Post('asientos')
  @RequierePermiso('contabilidad:editar')
  crearAsiento(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaAsiento)) b: z.infer<typeof esquemaAsiento>) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.conta.registrar(tx, { sociedadId: s, fecha: b.fecha, descripcion: b.descripcion, origen: 'manual', lineas: b.lineas }));
  }

  @Post('asientos/:id/anular')
  @RequierePermiso('contabilidad:aprobar')
  async anularAsiento(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [a] = await this.dbs.db.select().from(asientos).where(eq(asientos.id, id));
    if (!a) throw new NotFoundException('Asiento inexistente');
    if (!tienePermiso(u, 'contabilidad:aprobar', a.sociedadId)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    if (a.origen !== 'manual') throw new BadRequestException('Este asiento lo generó un comprobante, cobro o pago: se anula anulándolo en Ventas o en Compras');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.conta.anular(tx, id));
  }

  @Post('contabilizar-pendientes')
  @RequierePermiso('contabilidad:editar')
  pendientes(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.conta.contabilizarPendientes(tx, s));
  }

  // ── Libros y balances ──
  @Get('mayor/:cuentaId')
  @RequierePermiso('contabilidad:ver')
  async mayor(@Usuario() u: UsuarioSesion, @Param('cuentaId', ParseUUIDPipe) id: string, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    const m = await this.conta.mayor(id, r.desde, r.hasta);
    if (!tienePermiso(u, 'contabilidad:ver', m.cuenta.sociedadId)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return m;
  }

  @Get('sumas-y-saldos')
  @RequierePermiso('contabilidad:ver')
  sumas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    return this.conta.sumasYSaldos(this.sociedad(u, soc, 'contabilidad:ver'), r.desde, r.hasta);
  }

  @Get('iva-ventas')
  @RequierePermiso('contabilidad:ver')
  ivaVentas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    return this.conta.ivaVentas(this.sociedad(u, soc, 'contabilidad:ver'), r.desde, r.hasta);
  }

  // ── Cierre ──
  @Post('copiar-applysys')
  @RequierePermiso('contabilidad:aprobar')
  copiarApplysys(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaCopia)) b: z.infer<typeof esquemaCopia>) {
    const s = this.sociedad(u, soc, 'contabilidad:aprobar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.copia.copiar(tx, s, b));
  }

  /** Cierre del ejercicio como APPLYSYS: asiento de cierre al 31/12 y de apertura al 01/01 con todas las cuentas. */
  @Post('cierre-ejercicio')
  @RequierePermiso('contabilidad:aprobar')
  cerrarEjercicio(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ ejercicio: z.number().int().min(2020).max(2100) }))) b: { ejercicio: number }) {
    const s = this.sociedad(u, soc, 'contabilidad:aprobar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.conta.cerrarEjercicio(tx, s, b.ejercicio));
  }

  @Post('reabrir-ejercicio')
  @RequierePermiso('contabilidad:aprobar')
  reabrirEjercicio(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ ejercicio: z.number().int().min(2020).max(2100) }))) b: { ejercicio: number }) {
    const s = this.sociedad(u, soc, 'contabilidad:aprobar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.conta.reabrirEjercicio(tx, s, b.ejercicio));
  }

  @Get('cierre')
  @RequierePermiso('contabilidad:ver')
  async cierre(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'contabilidad:ver');
    const [c] = await this.dbs.db.select().from(cierresContables).where(eq(cierresContables.sociedadId, s));
    return { cerradoHasta: c?.cerradoHasta ?? null };
  }

  /** Cierra (o reabre, con una fecha anterior) la contabilidad hasta una fecha. */
  @Put('cierre')
  @RequierePermiso('contabilidad:aprobar')
  fijarCierre(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ cerradoHasta: fecha }))) b: { cerradoHasta: string }) {
    const s = this.sociedad(u, soc, 'contabilidad:aprobar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      await tx.insert(cierresContables).values({ sociedadId: s, cerradoHasta: b.cerradoHasta }).onConflictDoUpdate({ target: cierresContables.sociedadId, set: { cerradoHasta: b.cerradoHasta } });
      return { cerradoHasta: b.cerradoHasta };
    });
  }
}
