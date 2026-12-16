import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { errorDeLinea, mapearProveedorApplysys, totalesFactura, unificarPorCuit } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { cuentas, cuentasTesoreria, facturasCompra, facturasCompraLineas, facturasCompraPercepciones, pagos, pagosAplicaciones, pagosMedios, proveedores, regimenesGanancias, sociedades, usuarios } from '../../db/esquema';
import { ComprasService } from './compras.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const texto = z.string().trim().optional().nullable();
const importe = z.coerce.number().finite();
const rango = z.object({ desde: fecha.default('2000-01-01'), hasta: fecha.default('2999-12-31') });
const esquemaProveedor = z.object({
  nombre: z.string().trim().min(2),
  razonSocial: texto,
  identificacionFiscal: texto,
  condicionIva: texto,
  cuentaGastoId: z.string().uuid().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  cbu: texto,
  plazoPagoDias: z.coerce.number().int().min(0).max(365).default(30),
  sujetoRetencion: z.boolean().default(false),
  regimenGanancias: z.coerce.number().int().optional().nullable(),
  inscriptoGanancias: z.boolean().default(true),
  exclusionGananciasHasta: fecha.optional().nullable(),
  retencionMotivo: texto,
  sueldos: z.boolean().optional(),
  notas: texto,
  activo: z.boolean().default(true),
});
const esquemaFactura = z
  .object({
    proveedorId: z.string().uuid(),
    tipo: z.enum(['FC', 'NC', 'ND']),
    letra: z.string().max(1).optional().nullable(),
    numero: z.string().trim().regex(/^\d{1,5}-\d{1,8}$/, 'Número con formato 0003-00001234'),
    fecha,
    vencimiento: fecha.optional().nullable(),
    moneda: z.string().length(3).default('ARS'),
    tipoCambio: z.coerce.number().positive().default(1),
    fechaDdjj: fecha.optional().nullable(),
    // Formato viejo (una sola cuenta): lo siguen usando las importaciones. Con líneas, estos totales se recalculan.
    neto: importe.nonnegative().default(0),
    iva: importe.nonnegative().default(0),
    percepcionIva: importe.nonnegative().default(0),
    percepcionIibb: importe.nonnegative().default(0),
    noGravado: importe.nonnegative().default(0),
    cuentaGastoId: z.string().uuid().optional().nullable(),
    lineas: z
      .array(
        z.object({
          cuentaId: z.string().uuid(),
          tipoIva: z.enum(['gravado', 'exento', 'no_gravado']).default('gravado'),
          alicuota: z.coerce.number().default(0),
          importe: importe,
          iva: importe.nonnegative().default(0),
          departamento: texto,
          comentario: texto,
        }),
      )
      .max(100)
      .optional(),
    percepciones: z
      .array(z.object({ tipo: z.enum(['iva', 'iibb']), jurisdiccion: texto, importe: importe.positive() }))
      .max(30)
      .optional(),
    detalle: texto,
    aplicaA: z.string().uuid().optional().nullable(),
  })
  .refine((f) => f.tipo === 'FC' || !!f.aplicaA, { message: 'Una nota de crédito o débito indica a qué factura ajusta', path: ['aplicaA'] })
  .refine((f) => !!f.lineas?.length || new Decimal(f.neto).plus(f.noGravado).gt(0), { message: 'Cargá al menos una línea con su importe', path: ['lineas'] })
  .refine((f) => (f.percepciones ?? []).every((p) => p.tipo !== 'iibb' || !!p.jurisdiccion), { message: 'Cada percepción de IIBB lleva su provincia', path: ['percepciones'] });
/** El encabezado de la factura, sin las líneas ni las percepciones (van a sus tablas). */
const sinListas = <T extends { lineas?: unknown; percepciones?: unknown }>({ lineas: _l, percepciones: _p, ...resto }: T) => resto;
const esquemaPago = z.object({
  proveedorId: z.string().uuid(),
  numero: texto,
  fecha,
  cuentaTesoreriaId: z.string().uuid().optional().nullable(),
  pagado: importe.nonnegative(),
  retGanancias: importe.nonnegative().default(0),
  retIva: importe.nonnegative().default(0),
  retIibb: importe.nonnegative().default(0),
  retSuss: importe.nonnegative().default(0),
  observaciones: texto,
  aplicaciones: z.array(z.object({ facturaCompraId: z.string().uuid(), importe: importe.positive() })).default([]),
  /** Formas de pago, como en APPLYSYS. Si vienen, lo pagado es su suma. */
  medios: z
    .array(
      z.object({
        forma: z.enum(['transferencia', 'cheque_propio', 'cheque_tercero', 'efectivo']),
        cuentaTesoreriaId: z.string().uuid(),
        importe: importe.positive(),
        acreditacion: fecha.optional().nullable(),
        numeroCheque: texto,
        comentario: texto,
      }),
    )
    .default([]),
});
const s2 = (n: number) => new Decimal(n).toFixed(2);

@ApiTags('Compras y pagos')
@Controller('compras')
export class ComprasController {
  constructor(
    private readonly dbs: DbService,
    private readonly compras: ComprasService,
  ) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha: las compras son de cada sociedad');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  private async cuentaGastoValida(sociedadId: string, id?: string | null) {
    if (!id) return;
    const [c] = await this.dbs.db.select().from(cuentas).where(eq(cuentas.id, id));
    if (!c || c.sociedadId !== sociedadId || !c.imputable) throw new BadRequestException('La cuenta de gasto tiene que ser una cuenta imputable de esta sociedad');
  }

  // ── Proveedores ──
  @Get('proveedores')
  @RequierePermiso('compras:ver')
  async listarProveedores(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const fs = await this.dbs.db.select({ p: proveedores, quien: usuarios.nombre }).from(proveedores).leftJoin(usuarios, eq(usuarios.id, proveedores.retencionDefinidaPor)).where(eq(proveedores.sociedadId, this.sociedad(u, soc, 'compras:ver')));
    return fs.map((f) => ({ ...f.p, retencionDefinidaPorNombre: f.quien }));
  }

  /**
   * Marca si al proveedor se le retiene o no al pagarle, con el motivo. Queda quién y cuándo lo decidió,
   * y todos lo ven al armar las próximas órdenes de pago.
   */
  @Post('proveedores/:id/retencion')
  @RequierePermiso('compras:editar')
  async definirRetencion(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ sujetoRetencion: z.boolean(), motivo: z.string().trim().min(3, 'Escribí por qué'), regimenGanancias: z.coerce.number().int().optional().nullable() }))) b: { sujetoRetencion: boolean; motivo: string; regimenGanancias?: number | null }) {
    const [p] = await this.dbs.db.select().from(proveedores).where(eq(proveedores.id, id));
    if (!p) throw new NotFoundException('Proveedor inexistente');
    this.sociedad(u, p.sociedadId, 'compras:editar');
    const regimen = b.sujetoRetencion ? (b.regimenGanancias ?? p.regimenGanancias) : p.regimenGanancias;
    if (b.sujetoRetencion && !regimen) throw new BadRequestException('Para retenerle indicá el concepto de la RG 830 (por ejemplo 94 servicios)');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(proveedores).set({ sujetoRetencion: b.sujetoRetencion, regimenGanancias: regimen, retencionMotivo: b.motivo, retencionDefinidaPor: u.id, retencionDefinidaEl: new Date() }).where(eq(proveedores.id, id)).returning());
    return { ...r, retencionDefinidaPorNombre: u.nombre };
  }

  @Post('proveedores')
  @RequierePermiso('compras:editar')
  async crearProveedor(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaProveedor)) b: z.infer<typeof esquemaProveedor>) {
    const s = this.sociedad(u, soc, 'compras:editar');
    await this.cuentaGastoValida(s, b.cuentaGastoId);
    const [p] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(proveedores).values({ ...b, sociedadId: s, email: b.email || null }).returning());
    return p;
  }

  @Patch('proveedores/:id')
  @RequierePermiso('compras:editar')
  async editarProveedor(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaProveedor.partial())) b: Partial<z.infer<typeof esquemaProveedor>>) {
    const [p] = await this.dbs.db.select().from(proveedores).where(eq(proveedores.id, id));
    if (!p) throw new NotFoundException('Proveedor inexistente');
    this.sociedad(u, p.sociedadId, 'compras:editar');
    await this.cuentaGastoValida(p.sociedadId, b.cuentaGastoId);
    const cambiaRetencion = (b.sujetoRetencion !== undefined && b.sujetoRetencion !== p.sujetoRetencion) || (b.retencionMotivo !== undefined && (b.retencionMotivo || null) !== p.retencionMotivo);
    const definida = cambiaRetencion ? { retencionDefinidaPor: u.id, retencionDefinidaEl: new Date() } : {};
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(proveedores).set({ ...b, ...definida, ...(b.email !== undefined ? { email: b.email || null } : {}) }).where(eq(proveedores.id, id)).returning());
    return r;
  }

  /**
   * Pasa los proveedores del export "Proveedores. Cartera" de APPLYSYS: crea los que faltan y completa
   * concepto RG 830, inscripción y condición de IVA de los que ya están (por CUIT o nombre).
   * Devuelve los que conviene revisar.
   */
  @Post('proveedores/importar-applysys')
  @RequierePermiso('compras:editar')
  importarApplysys(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ filas: z.array(z.record(z.unknown())).min(1).max(5000) }))) b: { filas: Record<string, unknown>[] }) {
    const s = this.sociedad(u, soc, 'compras:editar');
    const mapeados = unificarPorCuit(b.filas.map((f) => mapearProveedorApplysys(f as never)).filter((x): x is NonNullable<typeof x> => !!x));
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const existentes = await tx.select().from(proveedores).where(eq(proveedores.sociedadId, s));
      const res = { nuevos: 0, actualizados: 0, descartados: b.filas.length - mapeados.length, revisar: [] as { nombre: string; cuit: string | null; codigos: string; motivos: string[] }[] };
      const usados = new Set(existentes.map((p) => p.nombre.toLowerCase()));
      for (const m of mapeados) {
        const ya = existentes.find((p) => (m.identificacionFiscal && p.identificacionFiscal === m.identificacionFiscal) || p.nombre.toLowerCase() === m.nombre.toLowerCase());
        const notas = [`Código en APPLYSYS: ${m.codigoAnterior}`, ...m.revisar.map((r) => `A revisar: ${r}`)].join('\n');
        const datos = { razonSocial: m.razonSocial, identificacionFiscal: m.identificacionFiscal, condicionIva: m.condicionIva, sujetoRetencion: m.sujetoRetencion, regimenGanancias: m.regimenGanancias, inscriptoGanancias: m.inscriptoGanancias, plazoPagoDias: m.plazoPagoDias, notas };
        if (ya) {
          await tx.update(proveedores).set(datos).where(eq(proveedores.id, ya.id));
          res.actualizados++;
        } else {
          let nombre = m.nombre;
          if (usados.has(nombre.toLowerCase())) nombre = `${nombre} (${m.codigoAnterior.split(',')[0]})`;
          usados.add(nombre.toLowerCase());
          await tx.insert(proveedores).values({ ...datos, sociedadId: s, nombre, email: m.email });
          res.nuevos++;
        }
        if (m.revisar.length) res.revisar.push({ nombre: m.nombre, cuit: m.identificacionFiscal, codigos: m.codigoAnterior, motivos: m.revisar });
      }
      return res;
    });
  }

  // ── Facturas recibidas ──
  @Get('facturas')
  @RequierePermiso('compras:ver')
  facturas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.compras.facturas(this.sociedad(u, soc, 'compras:ver'));
  }

  @Post('facturas')
  @RequierePermiso('compras:editar')
  async crearFactura(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaFactura)) b: z.infer<typeof esquemaFactura>) {
    const s = this.sociedad(u, soc, 'compras:editar');
    const [p] = await this.dbs.db.select().from(proveedores).where(eq(proveedores.id, b.proveedorId));
    if (!p || p.sociedadId !== s) throw new BadRequestException('El proveedor no es de esta sociedad');
    await this.cuentaGastoValida(s, b.cuentaGastoId);
    const lineas = b.lineas ?? [];
    const percepciones = b.percepciones ?? [];
    for (const [i, l] of lineas.entries()) {
      const error = errorDeLinea({ ...l, alicuota: l.tipoIva === 'gravado' ? l.alicuota : 0 });
      if (error) throw new BadRequestException(`Línea ${i + 1}: ${error}`);
      await this.cuentaGastoValida(s, l.cuentaId);
    }
    const [soc_] = await this.dbs.db.select().from(sociedades).where(eq(sociedades.id, s));
    const tc = b.moneda === soc_.monedaFuncional ? 1 : b.tipoCambio;
    if (b.moneda !== soc_.monedaFuncional && tc === 1) throw new BadRequestException(`Falta el tipo de cambio ${b.moneda}/${soc_.monedaFuncional}`);
    if (lineas.length) {
      const t = totalesFactura(lineas.map((l) => ({ ...l, alicuota: l.tipoIva === 'gravado' ? l.alicuota : 0 })), percepciones);
      Object.assign(b, { neto: t.neto.toNumber(), noGravado: t.noGravado.toNumber(), iva: t.iva.toNumber(), percepcionIva: t.percepcionIva.toNumber(), percepcionIibb: t.percepcionIibb.toNumber() });
    }
    const total = new Decimal(b.neto).plus(b.iva).plus(b.percepcionIva).plus(b.percepcionIibb).plus(b.noGravado);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [rep] = await tx.select().from(facturasCompra).where(and(eq(facturasCompra.proveedorId, b.proveedorId), eq(facturasCompra.tipo, b.tipo), eq(facturasCompra.numero, b.numero)));
      if (rep && (rep.letra ?? '') === (b.letra ?? '')) throw new BadRequestException(`La ${b.tipo} ${b.letra ?? ''} ${b.numero} de este proveedor ya está cargada`);
      if (b.aplicaA) {
        const [f] = await tx.select().from(facturasCompra).where(eq(facturasCompra.id, b.aplicaA));
        if (!f || f.proveedorId !== b.proveedorId || f.tipo !== 'FC') throw new BadRequestException('La nota tiene que ajustar una factura del mismo proveedor');
      }
      const [f] = await tx
        .insert(facturasCompra)
        .values({
          ...sinListas(b),
          sociedadId: s,
          vencimiento: b.vencimiento ?? (b.tipo === 'NC' ? null : this.compras.vencimiento(b.fecha, p.plazoPagoDias)),
          tipoCambio: String(tc),
          neto: s2(b.neto),
          iva: s2(b.iva),
          percepcionIva: s2(b.percepcionIva),
          percepcionIibb: s2(b.percepcionIibb),
          noGravado: s2(b.noGravado),
          total: total.toFixed(2),
          totalLocal: total.times(tc).toFixed(2),
          cuentaGastoId: b.cuentaGastoId ?? lineas[0]?.cuentaId ?? p.cuentaGastoId,
        })
        .returning();
      if (lineas.length)
        await tx.insert(facturasCompraLineas).values(
          lineas.map((l, i) => ({ facturaId: f.id, orden: i + 1, cuentaId: l.cuentaId, tipoIva: l.tipoIva, alicuota: String(l.tipoIva === 'gravado' ? l.alicuota : 0), importe: s2(l.importe), iva: s2(l.iva), departamento: l.departamento ?? null, comentario: l.comentario ?? null })),
        );
      if (percepciones.length) await tx.insert(facturasCompraPercepciones).values(percepciones.map((x) => ({ facturaId: f.id, tipo: x.tipo, jurisdiccion: x.jurisdiccion ?? null, importe: s2(x.importe) })));
      await this.compras.contabilizarFactura(tx, f.id);
      return f;
    });
  }

  @Get('facturas/:id')
  @RequierePermiso('compras:ver')
  async factura(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const s = this.sociedad(u, soc, 'compras:ver');
    const [f] = await this.dbs.db.select().from(facturasCompra).where(eq(facturasCompra.id, id));
    if (!f || f.sociedadId !== s) throw new NotFoundException('Factura inexistente');
    const lineas = await this.dbs.db
      .select({ l: facturasCompraLineas, cuenta: cuentas.nombre, codigo: cuentas.codigo })
      .from(facturasCompraLineas)
      .innerJoin(cuentas, eq(cuentas.id, facturasCompraLineas.cuentaId))
      .where(eq(facturasCompraLineas.facturaId, id))
      .orderBy(asc(facturasCompraLineas.orden));
    const percepciones = await this.dbs.db.select().from(facturasCompraPercepciones).where(eq(facturasCompraPercepciones.facturaId, id));
    return { ...f, lineas: lineas.map((x) => ({ ...x.l, cuenta: x.cuenta, codigo: x.codigo })), percepciones };
  }

  @Post('facturas/:id/anular')
  @RequierePermiso('compras:aprobar')
  async anularFactura(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [f] = await this.dbs.db.select().from(facturasCompra).where(eq(facturasCompra.id, id));
    if (!f) throw new NotFoundException('Factura inexistente');
    this.sociedad(u, f.sociedadId, 'compras:aprobar');
    if (f.anulado) throw new BadRequestException('La factura ya está anulada');
    if (f.historico) throw new BadRequestException('Es un comprobante copiado de APPLYSYS: se corrige en APPLYSYS y se vuelve a copiar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.update(facturasCompra).set({ anulado: true }).where(eq(facturasCompra.id, id)).returning();
      await this.compras.anularAsientoDe(tx, 'factura_compra', id);
      return r;
    });
  }

  // ── Retención de Ganancias (RG 830) ──
  @Get('regimenes-ganancias')
  @RequierePermiso('compras:ver')
  regimenes() {
    return this.dbs.db.select().from(regimenesGanancias).orderBy(asc(regimenesGanancias.codigo), desc(regimenesGanancias.vigenteDesde));
  }

  @Post('pagos/calcular-retencion')
  @RequierePermiso('compras:ver')
  async calcular(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ proveedorId: z.string().uuid(), fecha, aplicaciones: esquemaPago.shape.aplicaciones }))) b: { proveedorId: string; fecha: string; aplicaciones: { facturaCompraId: string; importe: number }[] }) {
    this.sociedad(u, soc, 'compras:ver');
    return this.compras.calcularRetencion(this.dbs.db as never, b.proveedorId, b.fecha, b.aplicaciones);
  }

  // ── Pagos ──
  @Get('pagos')
  @RequierePermiso('compras:ver')
  async listarPagos(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const f = await this.compras.foto(this.sociedad(u, soc, 'compras:ver'));
    const prov = new Map(f.proveedores.map((p) => [p.id, p.nombre]));
    const num = new Map(f.facturas.map((x) => [x.id, x.numero]));
    const ms = f.pagos.length ? await this.dbs.db.select({ m: pagosMedios, cuenta: cuentasTesoreria.nombre }).from(pagosMedios).innerJoin(cuentasTesoreria, eq(cuentasTesoreria.id, pagosMedios.cuentaTesoreriaId)).where(inArray(pagosMedios.pagoId, f.pagos.map((p) => p.id))) : [];
    return f.pagos
      .map((p) => ({
        ...p,
        proveedor: prov.get(p.proveedorId) ?? '',
        aplicaciones: f.aplicaciones.filter((a) => a.pagoId === p.id).map((a) => ({ facturaCompraId: a.facturaCompraId, numero: num.get(a.facturaCompraId), importe: a.importe })),
        medios: ms.filter((x) => x.m.pagoId === p.id).map((x) => ({ ...x.m, cuenta: x.cuenta })),
      }))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  @Post('pagos')
  @RequierePermiso('compras:editar')
  async crearPago(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaPago)) b: z.infer<typeof esquemaPago>) {
    const s = this.sociedad(u, soc, 'compras:editar');
    const [p] = await this.dbs.db.select().from(proveedores).where(eq(proveedores.id, b.proveedorId));
    if (!p || p.sociedadId !== s) throw new BadRequestException('El proveedor no es de esta sociedad');
    // Como en APPLYSYS, la orden de pago sin número toma el que sigue (OP-00000001, OP-00000002…)
    if (!b.numero) {
      const [ult] = await this.dbs.db.select({ n: sql<number>`coalesce(max((substring(${pagos.numero} from '^OP-(\\d+)$'))::int), 0)` }).from(pagos).where(eq(pagos.sociedadId, s));
      b.numero = `OP-${String(Number(ult.n) + 1).padStart(8, '0')}`;
    }
    // Formas de pago: si no vienen, lo pagado sale todo de la cuenta elegida como una transferencia
    if (!b.medios.length && b.cuentaTesoreriaId && b.pagado > 0) b.medios = [{ forma: 'transferencia', cuentaTesoreriaId: b.cuentaTesoreriaId, importe: b.pagado, acreditacion: b.fecha, comentario: 'Orden de pago a proveedor' }];
    if (b.medios.length) {
      b.pagado = b.medios.reduce((a, x) => a.plus(x.importe), new Decimal(0)).toDecimalPlaces(2).toNumber();
      b.cuentaTesoreriaId = b.medios[0].cuentaTesoreriaId;
    }
    const ids = [...new Set(b.medios.map((x) => x.cuentaTesoreriaId))];
    if (ids.length) {
      const cs = await this.dbs.db.select().from(cuentasTesoreria).where(inArray(cuentasTesoreria.id, ids));
      if (cs.length !== ids.length || cs.some((c) => c.sociedadId !== s)) throw new BadRequestException('Cada forma de pago sale de una cuenta de esta sociedad');
    }
    const total = new Decimal(b.pagado).plus(b.retGanancias).plus(b.retIva).plus(b.retIibb).plus(b.retSuss);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      if (b.aplicaciones.length) {
        const fs = await tx.select().from(facturasCompra).where(inArray(facturasCompra.id, b.aplicaciones.map((a) => a.facturaCompraId)));
        if (fs.length !== b.aplicaciones.length || fs.some((f) => f.proveedorId !== b.proveedorId || f.anulado || f.tipo === 'NC')) throw new BadRequestException('Cada aplicación tiene que ser a una factura vigente del mismo proveedor');
        const aplicado = b.aplicaciones.reduce((a, x) => a.plus(x.importe), new Decimal(0));
        if (aplicado.minus(total).gt(0.01)) throw new BadRequestException(`Se aplican ${aplicado.toFixed(2)} pero el pago cancela ${total.toFixed(2)} (pagado + retenciones)`);
      }
      const { aplicaciones, medios, ...d } = b;
      // Se guarda con qué régimen y base se calculó Ganancias (para el certificado de retención y SICORE)
      const calc = await this.compras.calcularRetencion(tx, b.proveedorId, b.fecha, aplicaciones);
      const ganancias = calc.aplica ? { regimenGanancias: calc.regimen.codigo, baseGanancias: calc.base, calculoGanancias: calc } : {};
      const [pg] = await tx.insert(pagos).values({ ...d, ...ganancias, sociedadId: s, pagado: s2(d.pagado), retGanancias: s2(d.retGanancias), retIva: s2(d.retIva), retIibb: s2(d.retIibb), retSuss: s2(d.retSuss) }).returning();
      for (const a of aplicaciones) await tx.insert(pagosAplicaciones).values({ pagoId: pg.id, facturaCompraId: a.facturaCompraId, importe: s2(a.importe) });
      for (const x of medios) await tx.insert(pagosMedios).values({ ...x, pagoId: pg.id, importe: s2(x.importe), acreditacion: x.acreditacion ?? b.fecha });
      await this.compras.contabilizarPago(tx, pg.id);
      return pg;
    });
  }

  @Post('pagos/:id/anular')
  @RequierePermiso('compras:aprobar')
  async anularPago(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    const [p] = await this.dbs.db.select().from(pagos).where(eq(pagos.id, id));
    if (!p) throw new NotFoundException('Pago inexistente');
    this.sociedad(u, p.sociedadId, 'compras:aprobar');
    if (p.anulado) throw new BadRequestException('El pago ya está anulado');
    if (p.historico) throw new BadRequestException('Es un comprobante copiado de APPLYSYS: se corrige en APPLYSYS y se vuelve a copiar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.update(pagos).set({ anulado: true }).where(eq(pagos.id, id)).returning();
      await this.compras.anularAsientoDe(tx, 'pago', id);
      return r;
    });
  }

  // ── Consultas ──
  @Get('cuenta-corriente/:proveedorId')
  @RequierePermiso('compras:ver')
  async cuentaCorriente(@Usuario() u: UsuarioSesion, @Param('proveedorId', ParseUUIDPipe) id: string) {
    const r = await this.compras.cuentaCorriente(id);
    this.sociedad(u, r.proveedor.sociedadId, 'compras:ver');
    return r;
  }

  @Get('iva-compras')
  @RequierePermiso('compras:ver')
  ivaCompras(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    return this.compras.ivaCompras(this.sociedad(u, soc, 'compras:ver'), r.desde, r.hasta);
  }

  @Get('retenciones-practicadas')
  @RequierePermiso('compras:ver')
  retenciones(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(rango)) r: z.infer<typeof rango>) {
    return this.compras.retencionesPracticadas(this.sociedad(u, soc, 'compras:ver'), r.desde, r.hasta);
  }
}
