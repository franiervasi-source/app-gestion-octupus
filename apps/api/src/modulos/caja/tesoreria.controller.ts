import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AccionCheque, type EstadoCheque, movimientoDeCheque, tenenciaFondo, transicionCheque, validarRescate } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService, type Tx } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { cheques, cuentasTesoreria, fondos, fondosOperaciones, fondosValores, movimientosTesoreria } from '../../db/esquema';
import { CajaService } from './caja.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const texto = z.string().trim().optional().nullable();
const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const esquemaFondo = z.object({ nombre: z.string().trim().min(2), administradora: texto, moneda: z.string().length(3).default('ARS'), cuentaTesoreriaId: z.string().uuid().optional().nullable() });
const esquemaOperacion = z.object({ tipo: z.enum(['suscripcion', 'rescate', 'saldo_inicial']), fecha, importe: z.coerce.number().positive(), cuotapartes: z.coerce.number().positive(), cuentaBancoId: z.string().uuid().optional().nullable(), nota: texto });
const esquemaValor = z.object({ fecha, valorCuotaparte: z.coerce.number().positive() });
const esquemaCheque = z
  .object({
    tipo: z.enum(['recibido', 'emitido']),
    formato: z.enum(['fisico', 'echeq']).default('echeq'),
    numero: z.string().trim().min(1),
    banco: texto,
    librador: texto,
    cuitLibrador: texto,
    beneficiario: texto,
    importe: z.coerce.number().positive(),
    fechaEmision: fecha,
    fechaPago: fecha,
    clienteId: z.string().uuid().optional().nullable(),
    proveedorId: z.string().uuid().optional().nullable(),
    cuentaTesoreriaId: z.string().uuid().optional().nullable(),
    nota: texto,
  })
  .refine((c) => c.fechaPago >= c.fechaEmision, { message: 'La fecha de pago no puede ser anterior a la de emisión', path: ['fechaPago'] })
  .refine((c) => c.tipo === 'recibido' || !!c.cuentaTesoreriaId, { message: 'Indicá contra qué banco se emite', path: ['cuentaTesoreriaId'] });
const esquemaAccion = z.object({ fecha: fecha.optional(), cuentaTesoreriaId: z.string().uuid().optional().nullable(), endosadoA: texto, nota: texto });
const NOMBRE_ACCION: Record<AccionCheque, string> = { depositar: 'Depósito', acreditar: 'Acreditación', rechazar: 'Rechazo', endosar: 'Endoso', debitar: 'Débito', anular: 'Anulación' };

/** Fondos comunes de inversión y cheques, dentro de Caja y bancos. */
@ApiTags('Caja, bancos y gestión')
@Controller('caja')
export class TesoreriaController {
  constructor(
    private readonly dbs: DbService,
    private readonly caja: CajaService,
  ) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  private async cuentaDe(tx: Tx, sociedadId: string, id: string | null | undefined, que: string) {
    if (!id) throw new BadRequestException(`Elegí ${que}`);
    const [c] = await tx.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.id, id));
    if (!c || c.sociedadId !== sociedadId) throw new BadRequestException('La cuenta no es de esta sociedad');
    return c;
  }

  private async mover(tx: Tx, sociedadId: string, cuentaId: string, f: string, concepto: string, importe: Decimal, origen: string, rubroId: string | null, detalle?: string | null) {
    await tx.insert(movimientosTesoreria).values({ sociedadId, cuentaTesoreriaId: cuentaId, fecha: f, concepto, detalle: detalle ?? null, importe: importe.toFixed(2), rubroId, clasificadoPor: rubroId ? 'regla' : null, origen });
  }

  // ── Fondos ──
  @Get('fondos')
  @RequierePermiso('caja:ver')
  async listarFondos(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'caja:ver');
    const fs = await this.dbs.db.select().from(fondos).where(eq(fondos.sociedadId, s)).orderBy(asc(fondos.nombre));
    return Promise.all(
      fs.map(async (f) => {
        const ops = await this.dbs.db.select().from(fondosOperaciones).where(and(eq(fondosOperaciones.fondoId, f.id), eq(fondosOperaciones.anulado, false))).orderBy(desc(fondosOperaciones.fecha));
        const vals = await this.dbs.db.select().from(fondosValores).where(eq(fondosValores.fondoId, f.id)).orderBy(desc(fondosValores.fecha)).limit(60);
        const t = tenenciaFondo(ops.map((o) => ({ ...o, tipo: o.tipo as 'suscripcion' })), vals[0]?.valorCuotaparte ?? null);
        return {
          ...f,
          operaciones: ops,
          valores: vals,
          ultimoValor: vals[0] ?? null,
          cuotapartes: t.cuotapartes.toString(),
          suscripto: t.suscripto.toFixed(2),
          rescatado: t.rescatado.toFixed(2),
          invertidoNeto: t.invertidoNeto.toFixed(2),
          valorActual: t.valorActual?.toFixed(2) ?? null,
          ganancia: t.ganancia?.toFixed(2) ?? null,
          rendimiento: t.rendimiento?.toNumber() ?? null,
        };
      }),
    );
  }

  @Post('fondos')
  @RequierePermiso('caja:editar')
  crearFondo(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaFondo)) b: z.infer<typeof esquemaFondo>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      let cuentaTesoreriaId = b.cuentaTesoreriaId ?? null;
      if (cuentaTesoreriaId) await this.cuentaDe(tx, s, cuentaTesoreriaId, 'la cuenta del fondo');
      else {
        // Usa la cuenta de inversión con el mismo nombre si ya existe (por ejemplo, importada de los extractos); si no, la crea
        const [ya] = await tx.select().from(cuentasTesoreria).where(and(eq(cuentasTesoreria.sociedadId, s), sql`lower(${cuentasTesoreria.nombre}) = lower(${b.nombre})`));
        cuentaTesoreriaId = ya?.id ?? (await tx.insert(cuentasTesoreria).values({ sociedadId: s, nombre: b.nombre, tipo: 'inversion', moneda: b.moneda }).returning())[0].id;
      }
      const [f] = await tx.insert(fondos).values({ ...b, sociedadId: s, cuentaTesoreriaId }).returning();
      return f;
    });
  }

  /** Suscripción (sale del banco, entra al fondo) o rescate (al revés). Los dos movimientos no suman al resultado. */
  @Post('fondos/:id/operaciones')
  @RequierePermiso('caja:editar')
  async operar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaOperacion)) b: z.infer<typeof esquemaOperacion>) {
    const [f] = await this.dbs.db.select().from(fondos).where(eq(fondos.id, id));
    if (!f) throw new NotFoundException('Fondo inexistente');
    this.sociedad(u, f.sociedadId, 'caja:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      if (b.tipo === 'saldo_inicial') {
        // Tenencia que ya existía cuando se empezó a llevar el fondo: no mueve ningún banco.
        // La cuenta del fondo toma ese valor como saldo inicial a esa fecha.
        const ya = await tx.select().from(fondosOperaciones).where(and(eq(fondosOperaciones.fondoId, id), eq(fondosOperaciones.anulado, false)));
        if (ya.length) throw new BadRequestException('El saldo inicial va antes de cualquier operación: este fondo ya tiene operaciones cargadas');
        const [op] = await tx.insert(fondosOperaciones).values({ ...b, cuentaBancoId: null, fondoId: id, importe: new Decimal(b.importe).toFixed(2), cuotapartes: new Decimal(b.cuotapartes).toFixed(6) }).returning();
        if (f.cuentaTesoreriaId) await tx.update(cuentasTesoreria).set({ saldoInicial: new Decimal(b.importe).toFixed(2), fechaSaldoInicial: b.fecha }).where(eq(cuentasTesoreria.id, f.cuentaTesoreriaId));
        await tx.insert(fondosValores).values({ fondoId: id, fecha: b.fecha, valorCuotaparte: new Decimal(b.importe).div(b.cuotapartes).toFixed(6) }).onConflictDoNothing();
        return op;
      }
      const banco = await this.cuentaDe(tx, f.sociedadId, b.cuentaBancoId, b.tipo === 'suscripcion' ? 'el banco de donde sale la plata' : 'el banco adonde entra la plata');
      if (b.tipo === 'rescate') {
        const ops = await tx.select().from(fondosOperaciones).where(and(eq(fondosOperaciones.fondoId, id), eq(fondosOperaciones.anulado, false)));
        const error = validarRescate(ops.map((o) => ({ ...o, tipo: o.tipo as 'suscripcion' })), b.cuotapartes);
        if (error) throw new BadRequestException(error);
      }
      const [op] = await tx.insert(fondosOperaciones).values({ ...b, fondoId: id, importe: new Decimal(b.importe).toFixed(2), cuotapartes: new Decimal(b.cuotapartes).toFixed(6) }).returning();
      const rubro = await this.caja.rubro(tx, 'Transferencias', 'Entre cuentas propias');
      const imp = new Decimal(b.importe);
      const nombre = b.tipo === 'suscripcion' ? `Suscripción ${f.nombre}` : `Rescate ${f.nombre}`;
      await this.mover(tx, f.sociedadId, banco.id, b.fecha, nombre, b.tipo === 'suscripcion' ? imp.neg() : imp, 'fondo', rubro.id, `${b.cuotapartes} cuotapartes`);
      if (f.cuentaTesoreriaId) await this.mover(tx, f.sociedadId, f.cuentaTesoreriaId, b.fecha, nombre, b.tipo === 'suscripcion' ? imp : imp.neg(), 'fondo', rubro.id, `${b.cuotapartes} cuotapartes`);
      // Una operación también fija el valor de la cuotaparte de ese día
      await tx.insert(fondosValores).values({ fondoId: id, fecha: b.fecha, valorCuotaparte: imp.div(b.cuotapartes).toFixed(6) }).onConflictDoNothing();
      return op;
    });
  }

  @Post('fondos/:id/valores')
  @RequierePermiso('caja:editar')
  async valor(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaValor)) b: z.infer<typeof esquemaValor>) {
    const [f] = await this.dbs.db.select().from(fondos).where(eq(fondos.id, id));
    if (!f) throw new NotFoundException('Fondo inexistente');
    this.sociedad(u, f.sociedadId, 'caja:editar');
    const v = new Decimal(b.valorCuotaparte).toFixed(6);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.insert(fondosValores).values({ fondoId: id, fecha: b.fecha, valorCuotaparte: v }).onConflictDoUpdate({ target: [fondosValores.fondoId, fondosValores.fecha], set: { valorCuotaparte: v } }).returning();
      return r;
    });
  }

  // ── Cheques ──
  @Get('cheques')
  @RequierePermiso('caja:ver')
  listarCheques(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.dbs.db.select().from(cheques).where(eq(cheques.sociedadId, this.sociedad(u, soc, 'caja:ver'))).orderBy(asc(cheques.fechaPago));
  }

  @Post('cheques')
  @RequierePermiso('caja:editar')
  crearCheque(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaCheque)) b: z.infer<typeof esquemaCheque>) {
    const s = this.sociedad(u, soc, 'caja:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      if (b.cuentaTesoreriaId) await this.cuentaDe(tx, s, b.cuentaTesoreriaId, 'el banco');
      const [c] = await tx.insert(cheques).values({ ...b, sociedadId: s, importe: new Decimal(b.importe).toFixed(2), estado: b.tipo === 'recibido' ? 'en_cartera' : 'emitido' }).returning();
      return c;
    });
  }

  /** Depositar, acreditar, rechazar, endosar, debitar o anular. Los que mueven plata generan el movimiento en el banco. */
  @Post('cheques/:id/:accion')
  @RequierePermiso('caja:editar')
  async accion(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Param('accion') accion: string, @Body(new ValidarZod(esquemaAccion)) b: z.infer<typeof esquemaAccion>) {
    if (!(accion in NOMBRE_ACCION)) throw new NotFoundException('Acción desconocida');
    const acc = accion as AccionCheque;
    const [c] = await this.dbs.db.select().from(cheques).where(eq(cheques.id, id));
    if (!c) throw new NotFoundException('Cheque inexistente');
    this.sociedad(u, c.sociedadId, 'caja:editar');
    const t = transicionCheque(c.tipo as 'recibido', c.estado as EstadoCheque, acc);
    if ('error' in t) throw new BadRequestException(t.error);
    const f = b.fecha ?? hoy();
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const cambios: Partial<typeof cheques.$inferInsert> = { estado: t.estado };
      let cuentaId = c.cuentaTesoreriaId;
      if (acc === 'depositar') {
        cuentaId = (await this.cuentaDe(tx, c.sociedadId, b.cuentaTesoreriaId, 'el banco donde se deposita')).id;
        Object.assign(cambios, { cuentaTesoreriaId: cuentaId, fechaDeposito: f });
      }
      if (acc === 'endosar') {
        if (!b.endosadoA) throw new BadRequestException('Indicá a quién se endosa');
        cambios.endosadoA = b.endosadoA;
      }
      if (b.nota) cambios.nota = [c.nota, `${NOMBRE_ACCION[acc]} ${f}: ${b.nota}`].filter(Boolean).join('\n');
      const mov = movimientoDeCheque(c.tipo as 'recibido', c.estado as EstadoCheque, acc, c.importe);
      if (mov && cuentaId) {
        const quien = c.tipo === 'recibido' ? c.librador : c.beneficiario;
        await this.mover(tx, c.sociedadId, cuentaId, f, `${NOMBRE_ACCION[acc]} cheque ${c.numero}${quien ? ` ${quien}` : ''}`, mov, 'cheque', null, c.cuitLibrador);
      }
      const [r] = await tx.update(cheques).set(cambios).where(eq(cheques.id, id)).returning();
      return r;
    });
  }
}
