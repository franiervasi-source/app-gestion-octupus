import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import Decimal from 'decimal.js';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { cuentas, cuentasTesoreria, movimientosTesoreria, reglasRubro, rubrosGestion } from '../../db/esquema';
import { VentasService } from '../ventas/ventas.service';
import { CajaService } from './caja.service';
import { ErpService } from './erp.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const opcional = z.string().trim().optional().nullable();
const esquemaCuenta = z.object({
  nombre: z.string().trim().min(2),
  tipo: z.enum(['banco', 'caja', 'inversion', 'tarjeta', 'exterior']).default('banco'),
  moneda: z.string().length(3).default('ARS'),
  cuentaContableId: z.string().uuid().optional().nullable(),
  saldoInicial: z.coerce.number().default(0),
  fechaSaldoInicial: fecha.optional().nullable(),
  activo: z.boolean().default(true),
});
const esquemaImportar = z.object({
  filas: z.array(z.object({ cuenta: z.string().min(1), fecha, concepto: opcional, detalle: opcional, importe: z.coerce.number().finite(), categoria: opcional, subcategoria: opcional, nota: opcional })).min(1).max(20000),
});
const esquemaMovimiento = z.object({ cuentaTesoreriaId: z.string().uuid(), fecha, concepto: z.string().trim().min(2), detalle: opcional, importe: z.coerce.number().finite().refine((v) => v !== 0, 'El importe no puede ser cero'), rubroId: z.string().uuid().optional().nullable(), nota: opcional });
const esquemaClasificar = z.object({ ids: z.array(z.string().uuid()).min(1).max(5000), rubroId: z.string().uuid().nullable(), regla: z.object({ patron: z.string().trim().min(3), signo: z.enum(['ingreso', 'egreso', 'ambos']) }).optional() });
const esquemaRubro = z.object({ categoria: z.string().trim().min(2), subcategoria: z.string().trim().min(1), orden: z.coerce.number().int().optional(), excluirDelResultado: z.boolean().default(false), activo: z.boolean().default(true) });
const consultaMovs = z.object({ cuentaId: z.string().uuid().optional(), desde: fecha.optional(), hasta: fecha.optional(), rubroId: z.string().uuid().optional(), sinClasificar: z.enum(['si', 'no']).default('no'), q: z.string().optional() });

@ApiTags('Caja, bancos y gestión')
@Controller()
export class CajaController {
  constructor(
    private readonly dbs: DbService,
    private readonly caja: CajaService,
    private readonly ventas: VentasService,
    private readonly erp: ErpService,
  ) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha: cajas y bancos son de cada sociedad');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  // ── Cuentas de tesorería ──
  @Get('caja/cuentas')
  @RequierePermiso('caja:ver')
  saldos(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.caja.saldos(this.sociedad(u, soc, 'caja:ver'));
  }

  @Post('caja/cuentas')
  @RequierePermiso('caja:editar')
  async crearCuenta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaCuenta)) b: z.infer<typeof esquemaCuenta>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    await this.validarCuentaContable(s, b.cuentaContableId);
    const [c] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(cuentasTesoreria).values({ ...b, sociedadId: s, saldoInicial: new Decimal(b.saldoInicial).toFixed(2) }).returning());
    return c;
  }

  @Patch('caja/cuentas/:id')
  @RequierePermiso('caja:editar')
  async editarCuenta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaCuenta.partial())) b: Partial<z.infer<typeof esquemaCuenta>>) {
    const [c] = await this.dbs.db.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.id, id));
    if (!c) throw new NotFoundException('Cuenta inexistente');
    this.sociedad(u, c.sociedadId, 'caja:editar');
    await this.validarCuentaContable(c.sociedadId, b.cuentaContableId);
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(cuentasTesoreria).set({ ...b, saldoInicial: b.saldoInicial === undefined ? undefined : new Decimal(b.saldoInicial).toFixed(2) }).where(eq(cuentasTesoreria.id, id)).returning());
    return r;
  }

  private async validarCuentaContable(sociedadId: string, id?: string | null) {
    if (!id) return;
    const [c] = await this.dbs.db.select().from(cuentas).where(eq(cuentas.id, id));
    if (!c || c.sociedadId !== sociedadId || !c.imputable) throw new BadRequestException('La cuenta contable tiene que ser una cuenta imputable de esta sociedad');
  }

  // ── Movimientos ──
  @Get('caja/movimientos')
  @RequierePermiso('caja:ver')
  movimientos(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(consultaMovs)) q: z.infer<typeof consultaMovs>) {
    return this.caja.movimientos(this.sociedad(u, soc, 'caja:ver'), { ...q, sinClasificar: q.sinClasificar === 'si' });
  }

  @Post('caja/movimientos')
  @RequierePermiso('caja:editar')
  async crearMovimiento(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaMovimiento)) b: z.infer<typeof esquemaMovimiento>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    const [c] = await this.dbs.db.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.id, b.cuentaTesoreriaId));
    if (!c || c.sociedadId !== s) throw new BadRequestException('La cuenta no es de esta sociedad');
    const [m] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(movimientosTesoreria).values({ ...b, sociedadId: s, importe: new Decimal(b.importe).toFixed(2), clasificadoPor: b.rubroId ? 'usuario' : null, origen: 'manual' }).returning());
    return m;
  }

  @Post('caja/importar')
  @RequierePermiso('caja:editar')
  importar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaImportar)) b: z.infer<typeof esquemaImportar>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.caja.importar(tx, s, b.filas));
  }

  @Post('caja/movimientos/clasificar')
  @RequierePermiso('caja:editar')
  clasificar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaClasificar)) b: z.infer<typeof esquemaClasificar>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.caja.clasificar(tx, s, b.ids, b.rubroId, b.regla));
  }

  @Get('caja/reglas')
  @RequierePermiso('caja:ver')
  reglas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.dbs.db.select().from(reglasRubro).where(eq(reglasRubro.sociedadId, this.sociedad(u, soc, 'caja:ver'))).orderBy(asc(reglasRubro.prioridad), asc(reglasRubro.patron));
  }

  @Patch('caja/reglas/:id')
  @RequierePermiso('caja:editar')
  async editarRegla(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ activo: z.boolean() }))) b: { activo: boolean }) {
    const [r] = await this.dbs.db.select().from(reglasRubro).where(eq(reglasRubro.id, id));
    if (!r) throw new NotFoundException('Regla inexistente');
    this.sociedad(u, r.sociedadId, 'caja:editar');
    const [x] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(reglasRubro).set(b).where(eq(reglasRubro.id, id)).returning());
    return x;
  }

  // ── Rubros y EERR de gestión ──
  @Get('gestion/rubros')
  rubros() {
    return this.dbs.db.select().from(rubrosGestion).orderBy(asc(rubrosGestion.orden), asc(rubrosGestion.categoria), asc(rubrosGestion.subcategoria));
  }

  @Post('gestion/rubros')
  @RequierePermiso('caja:editar')
  crearRubro(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaRubro)) b: z.infer<typeof esquemaRubro>) {
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const r = await this.caja.rubro(tx, b.categoria, b.subcategoria);
      const [x] = await tx.update(rubrosGestion).set({ excluirDelResultado: b.excluirDelResultado, ...(b.orden !== undefined ? { orden: b.orden } : {}) }).where(eq(rubrosGestion.id, r.id)).returning();
      return x;
    });
  }

  @Patch('gestion/rubros/:id')
  @RequierePermiso('caja:editar')
  async editarRubro(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaRubro.partial())) b: Partial<z.infer<typeof esquemaRubro>>) {
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(rubrosGestion).set(b).where(eq(rubrosGestion.id, id)).returning());
    if (!r) throw new NotFoundException('Rubro inexistente');
    return r;
  }

  @Get('gestion/eerr')
  @RequierePermiso('gestion:ver')
  eerr(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ anio: z.coerce.number().int().min(2000).max(2100), moneda: z.enum(['local', 'USD']).default('local'), fuente: z.enum(['caja', 'erp']).default('caja') }))) q: { anio: number; moneda: 'local' | 'USD'; fuente: 'caja' | 'erp' }) {
    if (soc && !tienePermiso(u, 'gestion:ver', soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return q.fuente === 'erp' ? this.erp.eerr(soc, q.anio, q.moneda) : this.caja.eerr(soc, q.anio, q.moneda);
  }

  /** Lo que ve un accionista: resultado del año, caja, lo que hay por cobrar y los principales clientes. En dólares. */
  @Get('gestion/resumen')
  @RequierePermiso('gestion:ver')
  async resumen(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ anio: z.coerce.number().int().min(2000).max(2100) }))) q: { anio: number }) {
    if (soc && !tienePermiso(u, 'gestion:ver', soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    const e = await this.caja.eerr(soc, q.anio, 'USD');
    const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const mesActual = q.anio === Number(hoy.slice(0, 4)) ? Number(hoy.slice(5, 7)) : 12;
    const clientes = e.filas.filter((f) => f.categoria === 'Ingresos' && f.subcategoria).map((f) => ({ cliente: f.subcategoria!, total: f.total })).sort((a, b) => b.total - a.total);
    const egresos = e.filas.filter((f) => f.subcategoria === null && f.categoria !== 'Ingresos' && !f.excluida).map((f) => ({ categoria: f.categoria, total: f.total })).sort((a, b) => a.total - b.total);
    let caja: { cuenta: string; moneda: string; saldo: string; sinSaldoInicial: boolean }[] = [];
    if (soc && tienePermiso(u, 'caja:ver', soc)) caja = (await this.caja.saldos(soc)).filter((c) => c.activo).map((c) => ({ cuenta: c.nombre, moneda: c.moneda, saldo: c.saldo, sinSaldoInicial: !c.fechaSaldoInicial && c.movimientos > 0 }));
    let cobranza: { mes: string; moneda: string; importe: number; atrasado: boolean }[] = [];
    if (tienePermiso(u, 'ventas:ver', soc)) {
      const p = await this.ventas.proyectada(soc);
      const m = new Map<string, { mes: string; moneda: string; importe: number; atrasado: boolean }>();
      for (const i of p) {
        const k = `${i.atrasado ? 'atrasado' : i.fechaEsperada.slice(0, 7)}|${i.moneda}`;
        const x = m.get(k) ?? { mes: i.atrasado ? 'atrasado' : i.fechaEsperada.slice(0, 7), moneda: i.moneda, importe: 0, atrasado: i.atrasado };
        x.importe += Number(i.importe);
        m.set(k, x);
      }
      cobranza = [...m.values()].sort((a, b) => (a.mes === 'atrasado' ? -1 : b.mes === 'atrasado' ? 1 : a.mes.localeCompare(b.mes))).slice(0, 5);
    }
    return {
      anio: q.anio,
      mesesConDatos: mesActual,
      ingresos: e.ingresos,
      resultado: e.resultado,
      margen: e.ingresos.total ? e.resultado.total / e.ingresos.total : null,
      clientes: clientes.slice(0, 8),
      egresos: egresos.slice(0, 6),
      caja,
      cobranza,
      tipoCambio: e.tipoCambio,
    };
  }
}
