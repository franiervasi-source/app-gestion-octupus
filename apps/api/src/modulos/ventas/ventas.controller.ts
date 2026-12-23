import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ALICUOTAS_IVA, ivaDe, periodosDeContrato, totalCancelado } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, Usuario, type UsuarioSesion, tienePermiso } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { cheques, clientes, cobros, cobrosAplicaciones, cobrosMedios, comprobantes, cuotas, cuotasComprobantes, cuentasTesoreria, servicios, sociedades } from '../../db/esquema';
import { ContabilidadService } from '../contabilidad/contabilidad.service';
import { VentasService } from './ventas.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const importe = z.coerce.number().finite();
const texto = z.string().trim().optional().nullable();

const esquemaCliente = z.object({
  sociedadId: z.string().uuid(),
  nombre: z.string().trim().min(2),
  razonSocial: texto,
  identificacionFiscal: texto,
  condicionIva: texto,
  email: z.string().email().optional().nullable().or(z.literal('')),
  plazoPagoDias: z.coerce.number().int().min(0).max(365).default(30),
  monedaFacturacion: z.string().length(3).default('USD'),
  recibeFce: z.boolean().default(false),
  motivoSinFce: texto,
  notas: texto,
  activo: z.boolean().default(true),
});
const esquemaServicio = z.object({ clienteId: z.string().uuid(), descripcion: z.string().trim().min(2), ordenCompra: texto, activo: z.boolean().default(true) });
const esquemaCuota = z.object({ servicioId: z.string().uuid(), periodo: fecha, moneda: z.string().length(3).default('USD'), neto: importe.nullable(), iva: importe.nullable().default(0), total: importe.nullable(), activo: z.boolean().default(true) });
const mes = z.string().regex(/^\d{4}-\d{2}$/, 'Mes AAAA-MM');
const esquemaContrato = z
  .object({
    clienteId: z.string().uuid().optional(),
    clienteNuevo: z.object({ nombre: z.string().trim().min(2), identificacionFiscal: texto, condicionIva: texto }).optional(),
    servicioId: z.string().uuid().optional(),
    descripcion: z.string().trim().min(2).optional(),
    ordenCompra: texto,
    moneda: z.string().length(3).default('USD'),
    neto: z.coerce.number().positive('El monto tiene que ser mayor a cero'),
    alicuotaIva: z.coerce.number().refine((v) => (ALICUOTAS_IVA as readonly number[]).includes(v), 'Alícuota de IVA inválida').default(21),
    desde: mes,
    hasta: mes,
    cadaMeses: z.coerce.number().int().refine((v) => [1, 2, 3, 4, 6, 12].includes(v), 'Frecuencia inválida').default(1),
  })
  .refine((v) => Boolean(v.clienteId) !== Boolean(v.clienteNuevo), 'Elegí un cliente o cargá uno nuevo')
  .refine((v) => Boolean(v.servicioId) || Boolean(v.descripcion), 'Elegí un servicio o escribí su descripción');
const esquemaComprobante = z
  .object({
    clienteId: z.string().uuid(),
    tipo: z.enum(['FC', 'NC', 'ND']),
    letra: z.string().max(1).optional().nullable(),
    numero: z.string().trim().regex(/^\d{1,5}-\d{1,8}$/, 'Número con formato 0007-00000262'),
    fecha,
    vencimiento: fecha.optional().nullable(),
    moneda: z.string().length(3),
    tipoCambio: z.coerce.number().positive().default(1),
    neto: importe,
    iva: importe.default(0),
    detalle: texto,
    ordenCompra: texto,
    aplicaA: z.string().uuid().optional().nullable(),
    fce: z.boolean().default(false),
    cae: texto,
    cuotas: z.array(z.string().uuid()).default([]),
  })
  .refine((c) => c.tipo === 'FC' || !!c.aplicaA, { message: 'Una nota de crédito o débito indica a qué factura ajusta', path: ['aplicaA'] });
const esquemaCobro = z.object({
  clienteId: z.string().uuid(),
  numero: texto,
  fecha,
  formaPago: z.string().default('Transferencia'),
  cuenta: texto,
  cuentaTesoreriaId: z.string().uuid().optional().nullable(),
  recibido: importe.nonnegative(),
  retIva: importe.nonnegative().default(0),
  retGanancias: importe.nonnegative().default(0),
  retSuss: importe.nonnegative().default(0),
  retIibb: importe.nonnegative().default(0),
  observaciones: texto,
  aplicaciones: z.array(z.object({ comprobanteId: z.string().uuid(), importe: importe.positive() })).default([]),
  /** Formas de cobro (como el recibo de APPLYSYS). Con formas, lo recibido es su suma. */
  medios: z
    .array(
      z
        .object({
          forma: z.enum(['transferencia', 'efectivo', 'cheque_tercero']),
          cuentaTesoreriaId: z.string().uuid().optional().nullable(),
          importe: importe.positive(),
          numeroCheque: texto,
          fechaPago: fecha.optional().nullable(),
          banco: texto,
          librador: texto,
          cuitLibrador: texto,
          comentario: texto,
        })
        .refine((m) => m.forma === 'cheque_tercero' || !!m.cuentaTesoreriaId, { message: 'Indicá a qué cuenta entró la transferencia o el efectivo', path: ['cuentaTesoreriaId'] })
        .refine((m) => m.forma !== 'cheque_tercero' || (!!m.numeroCheque && !!m.fechaPago), { message: 'Del cheque indicá el número y la fecha de pago', path: ['numeroCheque'] }),
    )
    .default([]),
});
const NOMBRE_FORMA: Record<string, string> = { transferencia: 'Transferencia', efectivo: 'Efectivo', cheque_tercero: 'Cheque de terceros' };
const esquemaGantt = z.object({
  moneda: z.string().length(3).default('USD'),
  filas: z
    .array(z.object({ pais: z.string().min(2).max(2), cliente: z.string().min(1), servicio: z.string().nullable().optional(), periodo: fecha, neto: importe.nullable().optional(), iva: importe.nullable().optional(), total: importe.nullable().optional() }))
    .min(1)
    .max(5000),
});
const s = (n: number) => new Decimal(n).toFixed(2);

@ApiTags('Ventas y cobranzas')
@Controller('ventas')
export class VentasController {
  constructor(
    private readonly dbs: DbService,
    private readonly ventas: VentasService,
    private readonly conta: ContabilidadService,
  ) {}

  /** La sociedad del cliente define en qué sociedad hace falta el permiso. */
  private async exigirEnSociedadDelCliente(u: UsuarioSesion, clienteId: string, permiso: string) {
    const [c] = await this.dbs.db.select().from(clientes).where(eq(clientes.id, clienteId));
    if (!c) throw new NotFoundException('Cliente inexistente');
    if (!tienePermiso(u, permiso, c.sociedadId)) throw new BadRequestException('No tenés permiso en la sociedad de este cliente');
    return c;
  }

  // ── Clientes y servicios ──
  @Get('clientes')
  @RequierePermiso('ventas:ver')
  listarClientes(@SociedadElegida() soc?: string) {
    return this.dbs.db.select().from(clientes).where(soc ? eq(clientes.sociedadId, soc) : undefined).orderBy(asc(clientes.nombre));
  }

  @Post('clientes')
  @RequierePermiso('ventas:editar')
  async crearCliente(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaCliente)) b: z.infer<typeof esquemaCliente>) {
    if (!tienePermiso(u, 'ventas:editar', b.sociedadId)) throw new BadRequestException('No tenés permiso en esa sociedad');
    const [c] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(clientes).values({ ...b, email: b.email || null }).returning());
    return c;
  }

  @Patch('clientes/:id')
  @RequierePermiso('ventas:editar')
  async editarCliente(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaCliente.partial())) b: Partial<z.infer<typeof esquemaCliente>>) {
    await this.exigirEnSociedadDelCliente(u, id, 'ventas:editar');
    const [c] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(clientes).set({ ...b, ...(b.email !== undefined ? { email: b.email || null } : {}) }).where(eq(clientes.id, id)).returning());
    return c;
  }

  @Get('servicios')
  @RequierePermiso('ventas:ver')
  async listarServicios(@SociedadElegida() soc?: string) {
    const filas = await this.dbs.db.select({ s: servicios, cliente: clientes.nombre, sociedadId: clientes.sociedadId }).from(servicios).innerJoin(clientes, eq(clientes.id, servicios.clienteId)).where(soc ? eq(clientes.sociedadId, soc) : undefined).orderBy(asc(clientes.nombre), asc(servicios.descripcion));
    return filas.map((f) => ({ ...f.s, cliente: f.cliente, sociedadId: f.sociedadId }));
  }

  @Post('servicios')
  @RequierePermiso('ventas:editar')
  async crearServicio(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaServicio)) b: z.infer<typeof esquemaServicio>) {
    await this.exigirEnSociedadDelCliente(u, b.clienteId, 'ventas:editar');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(servicios).values(b).returning());
    return r;
  }

  @Patch('servicios/:id')
  @RequierePermiso('ventas:editar')
  async editarServicio(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaServicio.omit({ clienteId: true }).partial())) b: object) {
    const [sv] = await this.dbs.db.select().from(servicios).where(eq(servicios.id, id));
    if (!sv) throw new NotFoundException('Servicio inexistente');
    await this.exigirEnSociedadDelCliente(u, sv.clienteId, 'ventas:editar');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(servicios).set(b).where(eq(servicios.id, id)).returning());
    return r;
  }

  // ── Plan de facturación (Gantt) ──
  @Get('tablero')
  @RequierePermiso('ventas:ver')
  tablero(@SociedadElegida() soc?: string) {
    return this.ventas.tablero(soc);
  }

  @Post('cuotas')
  @RequierePermiso('ventas:editar')
  async crearCuota(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaCuota)) b: z.infer<typeof esquemaCuota>) {
    const [sv] = await this.dbs.db.select().from(servicios).where(eq(servicios.id, b.servicioId));
    if (!sv) throw new NotFoundException('Servicio inexistente');
    await this.exigirEnSociedadDelCliente(u, sv.clienteId, 'ventas:editar');
    const periodo = `${b.periodo.slice(0, 7)}-01`;
    const num = (v: number | null) => (v === null ? null : s(v));
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(cuotas).values({ ...b, periodo, neto: num(b.neto), iva: num(b.iva), total: num(b.total) }).returning());
    return r;
  }

  @Patch('cuotas/:id')
  @RequierePermiso('ventas:editar')
  async editarCuota(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaCuota.omit({ servicioId: true }).partial())) b: Partial<z.infer<typeof esquemaCuota>>) {
    const [q] = await this.dbs.db.select({ q: cuotas, clienteId: servicios.clienteId }).from(cuotas).innerJoin(servicios, eq(servicios.id, cuotas.servicioId)).where(eq(cuotas.id, id));
    if (!q) throw new NotFoundException('Cuota inexistente');
    await this.exigirEnSociedadDelCliente(u, q.clienteId, 'ventas:editar');
    const num = (v: number | null | undefined) => (v === undefined ? undefined : v === null ? null : s(v));
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) =>
      tx.update(cuotas).set({ ...b, periodo: b.periodo ? `${b.periodo.slice(0, 7)}-01` : undefined, neto: num(b.neto), iva: num(b.iva), total: num(b.total) }).where(eq(cuotas.id, id)).returning(),
    );
    return r;
  }

  /**
   * Arma un contrato desde la app: crea el cliente y el servicio si hacen falta, y una cuota por cada mes
   * que corresponda según la frecuencia. Reemplaza al Excel del Gantt para lo nuevo.
   */
  @Post('contratos')
  @RequierePermiso('ventas:editar')
  async crearContrato(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaContrato)) b: z.infer<typeof esquemaContrato>) {
    let periodos: string[];
    try {
      periodos = periodosDeContrato(b.desde, b.hasta, b.cadaMeses);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    let sociedadId: string;
    if (b.clienteId) sociedadId = (await this.exigirEnSociedadDelCliente(u, b.clienteId, 'ventas:editar')).sociedadId;
    else {
      if (!soc) throw new BadRequestException('Elegí la sociedad arriba a la derecha para dar de alta el cliente');
      if (!tienePermiso(u, 'ventas:editar', soc)) throw new BadRequestException('No tenés permiso en esa sociedad');
      sociedadId = soc;
    }
    const { iva, total } = ivaDe(b.neto, b.alicuotaIva);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      let clienteId = b.clienteId;
      if (!clienteId) {
        const [c] = await tx.insert(clientes).values({ sociedadId, nombre: b.clienteNuevo!.nombre, identificacionFiscal: b.clienteNuevo!.identificacionFiscal ?? null, condicionIva: b.clienteNuevo!.condicionIva ?? null, monedaFacturacion: b.moneda }).returning();
        clienteId = c.id;
      }
      let servicioId = b.servicioId;
      if (servicioId) {
        const [sv] = await tx.select().from(servicios).where(eq(servicios.id, servicioId));
        if (!sv || sv.clienteId !== clienteId) throw new BadRequestException('El servicio no es de ese cliente');
      } else {
        const [ya] = await tx.select().from(servicios).where(and(eq(servicios.clienteId, clienteId), sql`lower(${servicios.descripcion}) = lower(${b.descripcion!})`));
        if (ya) throw new BadRequestException(`El cliente ya tiene un servicio "${ya.descripcion}": elegilo en la lista para sumarle cuotas`);
        const [sv] = await tx.insert(servicios).values({ clienteId, descripcion: b.descripcion!, ordenCompra: b.ordenCompra ?? null }).returning();
        servicioId = sv.id;
      }
      await tx.insert(cuotas).values(periodos.map((periodo) => ({ servicioId: servicioId!, periodo, moneda: b.moneda, neto: s(b.neto), iva: iva.toFixed(2), total: total.toFixed(2) })));
      return { clienteId, servicioId, cuotas: periodos.length, total: total.mul(periodos.length).toFixed(2) };
    });
  }

  /** Saca una cuota del plan (queda registrada en la auditoría). No se puede si tiene facturas asignadas. */
  @Delete('cuotas/:id')
  @RequierePermiso('ventas:editar')
  async borrarCuota(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [q] = await this.dbs.db.select({ clienteId: servicios.clienteId }).from(cuotas).innerJoin(servicios, eq(servicios.id, cuotas.servicioId)).where(eq(cuotas.id, id));
    if (!q) throw new NotFoundException('Cuota inexistente');
    await this.exigirEnSociedadDelCliente(u, q.clienteId, 'ventas:editar');
    const asignadas = await this.dbs.db.select().from(cuotasComprobantes).where(eq(cuotasComprobantes.cuotaId, id));
    if (asignadas.length) throw new BadRequestException('La cuota tiene facturas asignadas: quitalas antes de borrarla');
    await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(cuotas).set({ activo: false }).where(eq(cuotas.id, id)));
    return { ok: true };
  }

  /** Reemplaza las facturas asignadas a una cuota (lo que en el Tablero eran los "ajustes"). */
  @Put('cuotas/:id/comprobantes')
  @RequierePermiso('ventas:editar')
  async asignar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ comprobantes: z.array(z.string().uuid()) }))) b: { comprobantes: string[] }) {
    const [q] = await this.dbs.db.select({ clienteId: servicios.clienteId }).from(cuotas).innerJoin(servicios, eq(servicios.id, cuotas.servicioId)).where(eq(cuotas.id, id));
    if (!q) throw new NotFoundException('Cuota inexistente');
    await this.exigirEnSociedadDelCliente(u, q.clienteId, 'ventas:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      for (const c of b.comprobantes) {
        const [comp] = await tx.select().from(comprobantes).where(eq(comprobantes.id, c));
        if (!comp || comp.clienteId !== q.clienteId || comp.tipo !== 'FC') throw new BadRequestException('Solo se asignan facturas del mismo cliente');
      }
      const actuales = await tx.select().from(cuotasComprobantes).where(eq(cuotasComprobantes.cuotaId, id));
      for (const a of actuales.filter((a) => !b.comprobantes.includes(a.comprobanteId))) await tx.delete(cuotasComprobantes).where(eq(cuotasComprobantes.id, a.id));
      for (const c of b.comprobantes.filter((c) => !actuales.some((a) => a.comprobanteId === c))) await tx.insert(cuotasComprobantes).values({ cuotaId: id, comprobanteId: c });
      return { ok: true };
    });
  }

  @Post('importar-gantt')
  @RequierePermiso('ventas:editar')
  importarGantt(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaGantt)) b: z.infer<typeof esquemaGantt>) {
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.ventas.importarGantt(tx, b.filas, b.moneda));
  }

  // ── Comprobantes ──
  @Get('comprobantes')
  @RequierePermiso('ventas:ver')
  listarComprobantes(@SociedadElegida() soc?: string) {
    return this.ventas.comprobantes(soc);
  }

  @Post('comprobantes')
  @RequierePermiso('ventas:editar')
  async crearComprobante(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaComprobante)) b: z.infer<typeof esquemaComprobante>) {
    const cli = await this.exigirEnSociedadDelCliente(u, b.clienteId, 'ventas:editar');
    const [soc] = await this.dbs.db.select().from(sociedades).where(eq(sociedades.id, cli.sociedadId));
    const tc = b.moneda === soc.monedaFuncional ? 1 : b.tipoCambio;
    if (b.moneda !== soc.monedaFuncional && tc === 1) throw new BadRequestException(`Falta el tipo de cambio ${b.moneda}/${soc.monedaFuncional}`);
    const total = new Decimal(b.neto).plus(b.iva);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      if (b.aplicaA) {
        const [f] = await tx.select().from(comprobantes).where(eq(comprobantes.id, b.aplicaA));
        if (!f || f.tipo !== 'FC' || f.clienteId !== b.clienteId) throw new BadRequestException('La nota tiene que ajustar una factura del mismo cliente');
      }
      const repetido = await tx.select().from(comprobantes).where(and(eq(comprobantes.sociedadId, cli.sociedadId), eq(comprobantes.tipo, b.tipo), eq(comprobantes.numero, b.numero)));
      if (repetido.some((r) => (r.letra ?? '') === (b.letra ?? ''))) throw new BadRequestException(`El comprobante ${b.tipo} ${b.letra ?? ''} ${b.numero} ya está cargado`);
      const { cuotas: ids, ...datos } = b;
      const [c] = await tx
        .insert(comprobantes)
        .values({
          ...datos,
          sociedadId: cli.sociedadId,
          vencimiento: b.vencimiento ?? (b.tipo === 'NC' ? null : this.ventas.vencimientoPorDefecto(b.fecha, cli.plazoPagoDias)),
          tipoCambio: String(tc),
          neto: s(b.neto),
          iva: s(b.iva),
          total: total.toFixed(2),
          totalLocal: total.times(tc).toFixed(2),
        })
        .returning();
      for (const cuotaId of b.tipo === 'FC' ? ids : []) await tx.insert(cuotasComprobantes).values({ cuotaId, comprobanteId: c.id });
      await this.conta.contabilizarComprobante(tx, c.id);
      return c;
    });
  }

  @Post('comprobantes/:id/anular')
  @RequierePermiso('ventas:aprobar')
  async anularComprobante(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [c] = await this.dbs.db.select().from(comprobantes).where(eq(comprobantes.id, id));
    if (!c) throw new NotFoundException('Comprobante inexistente');
    await this.exigirEnSociedadDelCliente(u, c.clienteId, 'ventas:aprobar');
    if (c.anulado) throw new BadRequestException('El comprobante ya está anulado');
    if (c.historico) throw new BadRequestException('Es un comprobante copiado de APPLYSYS: se corrige en APPLYSYS y se vuelve a copiar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.update(comprobantes).set({ anulado: true }).where(eq(comprobantes.id, id)).returning();
      await this.conta.anularPorOrigen(tx, 'comprobante', id);
      return r;
    });
  }

  // ── Cobros ──
  @Get('cobros')
  @RequierePermiso('ventas:ver')
  async listarCobros(@SociedadElegida() soc?: string) {
    const f = await this.ventas.foto(soc);
    const cli = new Map(f.clientes.map((c) => [c.id, c.nombre]));
    const num = new Map(f.comprobantes.map((c) => [c.id, c.numero]));
    const ids = f.cobros.map((c) => c.id);
    const ms = ids.length
      ? await this.dbs.db.select({ m: cobrosMedios, cuenta: cuentasTesoreria.nombre }).from(cobrosMedios).leftJoin(cuentasTesoreria, eq(cuentasTesoreria.id, cobrosMedios.cuentaTesoreriaId)).where(inArray(cobrosMedios.cobroId, ids))
      : [];
    return f.cobros
      .map((c) => ({
        ...c,
        cliente: cli.get(c.clienteId) ?? '',
        aplicaciones: f.aplicaciones.filter((a) => a.cobroId === c.id).map((a) => ({ comprobanteId: a.comprobanteId, numero: num.get(a.comprobanteId), importe: a.importe })),
        medios: ms.filter((x) => x.m.cobroId === c.id).map((x) => ({ ...x.m, cuenta: x.cuenta })),
      }))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  /** Próximo número de recibo: sigue la numeración de APPLYSYS (el último número, más uno). */
  @Get('cobros/proximo-numero')
  @RequierePermiso('ventas:ver')
  async proximoNumero(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    if (!soc) throw new BadRequestException('Elegí la sociedad');
    if (!tienePermiso(u, 'ventas:ver', soc)) throw new BadRequestException('No tenés acceso a esa sociedad');
    return { numero: await this.proximoRecibo(soc) };
  }

  private async proximoRecibo(sociedadId: string) {
    const [r] = await this.dbs.db.select({ n: sql<string | null>`max(${cobros.numero}::bigint)` }).from(cobros).where(and(eq(cobros.sociedadId, sociedadId), sql`${cobros.numero} ~ '^[0-9]{1,15}$'`));
    return r?.n ? String(BigInt(r.n) + 1n) : '1';
  }

  /** Lo que va impreso en el recibo: la sociedad, el cliente, lo que cancela, cómo se cobró y las retenciones. */
  @Get('cobros/:id/recibo')
  @RequierePermiso('ventas:ver')
  async recibo(@Usuario() u: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    const [c] = await this.dbs.db.select().from(cobros).where(eq(cobros.id, id));
    if (!c) throw new NotFoundException('Cobro inexistente');
    const cli = await this.exigirEnSociedadDelCliente(u, c.clienteId, 'ventas:ver');
    const [soc] = await this.dbs.db.select().from(sociedades).where(eq(sociedades.id, c.sociedadId));
    const apls = await this.dbs.db
      .select({ importe: cobrosAplicaciones.importe, tipo: comprobantes.tipo, letra: comprobantes.letra, numero: comprobantes.numero, fecha: comprobantes.fecha, vencimiento: comprobantes.vencimiento, fce: comprobantes.fce })
      .from(cobrosAplicaciones)
      .innerJoin(comprobantes, eq(comprobantes.id, cobrosAplicaciones.comprobanteId))
      .where(eq(cobrosAplicaciones.cobroId, id));
    const medios = await this.dbs.db.select({ m: cobrosMedios, cuenta: cuentasTesoreria.nombre }).from(cobrosMedios).leftJoin(cuentasTesoreria, eq(cuentasTesoreria.id, cobrosMedios.cuentaTesoreriaId)).where(eq(cobrosMedios.cobroId, id));
    const ret = { iva: c.retIva, ganancias: c.retGanancias, suss: c.retSuss, iibb: c.retIibb };
    return {
      sociedad: { razonSocial: soc.razonSocial, cuit: soc.identificacionFiscal, domicilio: soc.domicilio, ingresosBrutos: soc.ingresosBrutos },
      cliente: { nombre: cli.nombre, razonSocial: cli.razonSocial, cuit: cli.identificacionFiscal },
      numero: c.numero,
      fecha: c.fecha,
      anulado: c.anulado,
      observaciones: c.observaciones,
      aplicaciones: apls,
      medios: medios.length
        ? medios.map((x) => ({ forma: NOMBRE_FORMA[x.m.forma] ?? x.m.forma, cuenta: x.cuenta, importe: x.m.importe, numeroCheque: x.m.numeroCheque, fechaPago: x.m.fechaPago, banco: x.m.banco, librador: x.m.librador, cuitLibrador: x.m.cuitLibrador }))
        : [{ forma: c.formaPago, cuenta: c.cuenta, importe: c.recibido }],
      recibido: c.recibido,
      retenciones: ret,
      total: totalCancelado(c.recibido, ret).toFixed(2),
    };
  }

  @Post('cobros')
  @RequierePermiso('ventas:editar')
  async crearCobro(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaCobro)) b: z.infer<typeof esquemaCobro>) {
    const cli = await this.exigirEnSociedadDelCliente(u, b.clienteId, 'ventas:editar');
    if (b.medios.length) {
      b.recibido = b.medios.reduce((a, x) => a.plus(x.importe), new Decimal(0)).toDecimalPlaces(2).toNumber();
      b.cuentaTesoreriaId = b.medios.find((x) => x.cuentaTesoreriaId)?.cuentaTesoreriaId ?? null;
      b.formaPago = [...new Set(b.medios.map((x) => NOMBRE_FORMA[x.forma]))].join(' + ');
    }
    const total = totalCancelado(b.recibido, { iva: b.retIva, ganancias: b.retGanancias, suss: b.retSuss, iibb: b.retIibb });
    const cuentasUsadas = [...new Set([b.cuentaTesoreriaId, ...b.medios.map((x) => x.cuentaTesoreriaId)].filter((x): x is string => !!x))];
    for (const id of cuentasUsadas) {
      const [ct] = await this.dbs.db.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.id, id));
      if (!ct || ct.sociedadId !== cli.sociedadId || !ct.activo) throw new BadRequestException('La cuenta donde entró el cobro no es de esta sociedad');
      if (id === b.cuentaTesoreriaId) b.cuenta = ct.nombre;
    }
    if (!b.numero) b.numero = await this.proximoRecibo(cli.sociedadId);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      await this.ventas.validarCobro(tx, b.clienteId, total, b.aplicaciones);
      const { aplicaciones, medios, ...d } = b;
      const [c] = await tx.insert(cobros).values({ ...d, sociedadId: cli.sociedadId, recibido: s(d.recibido), retIva: s(d.retIva), retGanancias: s(d.retGanancias), retSuss: s(d.retSuss), retIibb: s(d.retIibb) }).returning();
      for (const a of aplicaciones) await tx.insert(cobrosAplicaciones).values({ cobroId: c.id, comprobanteId: a.comprobanteId, importe: s(a.importe) });
      for (const x of medios) {
        let chequeId: string | null = null;
        if (x.forma === 'cheque_tercero') {
          // El cheque queda en la cartera de Caja y bancos, listo para depositar o endosar
          const [ch] = await tx
            .insert(cheques)
            .values({ sociedadId: cli.sociedadId, tipo: 'recibido', formato: 'echeq', numero: x.numeroCheque!, banco: x.banco, librador: x.librador ?? cli.razonSocial ?? cli.nombre, cuitLibrador: x.cuitLibrador ?? cli.identificacionFiscal, importe: s(x.importe), fechaEmision: b.fecha, fechaPago: x.fechaPago!, clienteId: cli.id, estado: 'en_cartera', nota: `Recibo ${c.numero}` })
            .returning();
          chequeId = ch.id;
        }
        await tx.insert(cobrosMedios).values({ ...x, cobroId: c.id, importe: s(x.importe), chequeId, fechaPago: x.fechaPago ?? null, cuentaTesoreriaId: x.forma === 'cheque_tercero' ? null : x.cuentaTesoreriaId });
      }
      await this.conta.contabilizarCobro(tx, c.id);
      return c;
    });
  }

  @Post('cobros/:id/anular')
  @RequierePermiso('ventas:aprobar')
  async anularCobro(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [c] = await this.dbs.db.select().from(cobros).where(eq(cobros.id, id));
    if (!c) throw new NotFoundException('Cobro inexistente');
    await this.exigirEnSociedadDelCliente(u, c.clienteId, 'ventas:aprobar');
    if (c.anulado) throw new BadRequestException('El cobro ya está anulado');
    if (c.historico) throw new BadRequestException('Es un comprobante copiado de APPLYSYS: se corrige en APPLYSYS y se vuelve a copiar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.update(cobros).set({ anulado: true }).where(eq(cobros.id, id)).returning();
      // Los cheques del recibo que siguen en la cartera se anulan con él; uno ya depositado o endosado se resuelve en Caja y bancos
      const chs = (await tx.select({ id: cobrosMedios.chequeId }).from(cobrosMedios).where(eq(cobrosMedios.cobroId, id))).map((x) => x.id).filter((x): x is string => !!x);
      if (chs.length) await tx.update(cheques).set({ estado: 'anulado' }).where(and(inArray(cheques.id, chs), eq(cheques.estado, 'en_cartera')));
      await this.conta.anularPorOrigen(tx, 'cobro', id);
      return r;
    });
  }

  // ── Consultas ──
  @Get('cuenta-corriente/:clienteId')
  @RequierePermiso('ventas:ver')
  async cuentaCorriente(@Usuario() u: UsuarioSesion, @Param('clienteId', ParseUUIDPipe) id: string) {
    await this.exigirEnSociedadDelCliente(u, id, 'ventas:ver');
    return this.ventas.cuentaCorriente(id);
  }

  @Get('cobranza-proyectada')
  @RequierePermiso('ventas:ver')
  proyectada(@SociedadElegida() soc?: string) {
    return this.ventas.proyectada(soc);
  }

  @Get('retenciones')
  @RequierePermiso('ventas:ver')
  retenciones(@SociedadElegida() soc: string | undefined, @Query('desde') desde = '2000-01-01', @Query('hasta') hasta = '2999-12-31') {
    return this.ventas.retenciones(soc, desde, hasta);
  }
}
