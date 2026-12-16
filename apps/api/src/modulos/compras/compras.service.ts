import { BadRequestException, Injectable } from '@nestjs/common';
import { asientoDeFacturaCompra, asientoDePago, baseSinIva, calcularRetencionGanancias, CLAVES_COMPRAS, facturasConSaldo, sumarDias } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { asientos, cuentasTesoreria, escalasGanancias, facturasCompra, facturasCompraLineas, pagos, pagosMedios, pagosAplicaciones, proveedores, regimenesGanancias } from '../../db/esquema';
import { ContabilidadService, hoyAr } from '../contabilidad/contabilidad.service';

/** Compras: facturas recibidas, pagos con retenciones practicadas, saldos con proveedores y libros. */
@Injectable()
export class ComprasService {
  constructor(
    private readonly dbs: DbService,
    private readonly conta: ContabilidadService,
  ) {}

  async foto(sociedadId: string, hoy = hoyAr()) {
    const db = this.dbs.db;
    const [provs, facs, pgs] = await Promise.all([
      db.select().from(proveedores).where(eq(proveedores.sociedadId, sociedadId)).orderBy(asc(proveedores.nombre)),
      db.select().from(facturasCompra).where(eq(facturasCompra.sociedadId, sociedadId)),
      db.select().from(pagos).where(eq(pagos.sociedadId, sociedadId)),
    ]);
    const apls = pgs.length ? await db.select().from(pagosAplicaciones).where(inArray(pagosAplicaciones.pagoId, pgs.map((p) => p.id))) : [];
    const pagoDe = new Map(pgs.map((p) => [p.id, p]));
    const saldos = facturasConSaldo(
      facs.map((f) => ({ ...f, tipo: f.tipo as 'FC', totalMoneda: f.total })),
      apls.filter((a) => !pagoDe.get(a.pagoId)?.anulado).map((a) => ({ comprobanteId: a.facturaCompraId, importe: a.importe, fecha: pagoDe.get(a.pagoId)!.fecha })),
      hoy,
    );
    return { proveedores: provs, facturas: facs, pagos: pgs, aplicaciones: apls, saldos };
  }

  async facturas(sociedadId: string) {
    const f = await this.foto(sociedadId);
    const prov = new Map(f.proveedores.map((p) => [p.id, p.nombre]));
    const s = new Map(f.saldos.map((x) => [x.factura.id, x]));
    return f.facturas
      .map((x) => ({ ...x, proveedor: prov.get(x.proveedorId) ?? '', saldo: s.get(x.id)?.saldo.toFixed(2) ?? null, estado: s.get(x.id)?.estado ?? (x.anulado ? 'anulada' : null) }))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  async cuentaCorriente(proveedorId: string) {
    const [p] = await this.dbs.db.select().from(proveedores).where(eq(proveedores.id, proveedorId));
    if (!p) throw new BadRequestException('Proveedor inexistente');
    const f = await this.foto(p.sociedadId);
    const movs: { id: string; fecha: string; tipo: string; referencia: string; debe: number; haber: number }[] = [];
    for (const x of f.facturas.filter((x) => x.proveedorId === proveedorId && !x.anulado)) {
      const nombre = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' }[x.tipo as 'FC'];
      // Desde el lado del proveedor: lo que le debemos va al haber
      movs.push({ id: x.id, fecha: x.fecha, tipo: nombre, referencia: `${x.letra ?? ''} ${x.numero}`.trim(), debe: x.tipo === 'NC' ? Number(x.totalLocal) : 0, haber: x.tipo === 'NC' ? 0 : Number(x.totalLocal) });
    }
    for (const x of f.pagos.filter((x) => x.proveedorId === proveedorId && !x.anulado)) {
      movs.push({ id: x.id, fecha: x.fecha, tipo: 'Pago', referencia: x.numero ?? '', debe: Number(x.pagado) + Number(x.retGanancias) + Number(x.retIva) + Number(x.retIibb) + Number(x.retSuss), haber: 0 });
    }
    movs.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.debe - b.debe);
    let saldo = 0;
    const filas = movs.map((m) => ({ ...m, saldo: (saldo = Math.round((saldo + m.haber - m.debe) * 100) / 100) }));
    const abiertas = f.saldos.filter((x) => f.facturas.find((y) => y.id === x.factura.id)?.proveedorId === proveedorId && ['a_cobrar', 'vencida', 'saldo_pendiente'].includes(x.estado));
    return { proveedor: p, movimientos: filas, saldo, facturasAbiertas: abiertas.map((x) => ({ id: x.factura.id, numero: f.facturas.find((y) => y.id === x.factura.id)!.numero, fecha: x.factura.fecha, vencimiento: x.factura.vencimiento, saldo: x.saldo.toFixed(2), estado: x.estado })) };
  }

  vencimiento(fecha: string, plazo: number) {
    return sumarDias(fecha, plazo);
  }

  async contabilizarFactura(tx: Tx, id: string) {
    const [x] = await tx.select({ f: facturasCompra, proveedor: proveedores.nombre, gastoProv: proveedores.cuentaGastoId }).from(facturasCompra).innerJoin(proveedores, eq(proveedores.id, facturasCompra.proveedorId)).where(eq(facturasCompra.id, id));
    if (!x || x.f.anulado || x.f.historico) return null;
    const m = await this.conta.mapa(tx, x.f.sociedadId, CLAVES_COMPRAS);
    const cuentaGastoId = x.f.cuentaGastoId ?? x.gastoProv;
    if (!m || !cuentaGastoId) return null;
    return this.conta.registrar(tx, {
      sociedadId: x.f.sociedadId,
      fecha: x.f.fecha,
      descripcion: `${{ FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' }[x.f.tipo as 'FC']} ${x.f.letra ?? ''} ${x.f.numero} de ${x.proveedor}`.replace(/\s+/g, ' '),
      origen: 'factura_compra',
      origenId: x.f.id,
      lineas: asientoDeFacturaCompra({ ...x.f, tipo: x.f.tipo as 'FC', proveedor: x.proveedor, cuentaGastoId, lineas: await tx.select({ cuentaId: facturasCompraLineas.cuentaId, importe: facturasCompraLineas.importe }).from(facturasCompraLineas).where(eq(facturasCompraLineas.facturaId, x.f.id)) }, m),
    });
  }

  async contabilizarPago(tx: Tx, id: string) {
    const [x] = await tx.select({ p: pagos, proveedor: proveedores.nombre }).from(pagos).innerJoin(proveedores, eq(proveedores.id, pagos.proveedorId)).where(eq(pagos.id, id));
    if (!x || x.p.anulado || x.p.historico) return null;
    const m = await this.conta.mapa(tx, x.p.sociedadId, CLAVES_COMPRAS);
    if (!m) return null;
    let cuentaBancoId: string | null = null;
    if (x.p.cuentaTesoreriaId) [{ cuentaBancoId }] = await tx.select({ cuentaBancoId: cuentasTesoreria.cuentaContableId }).from(cuentasTesoreria).where(eq(cuentasTesoreria.id, x.p.cuentaTesoreriaId));
    const medios = await tx.select({ cuentaBancoId: cuentasTesoreria.cuentaContableId, importe: pagosMedios.importe }).from(pagosMedios).innerJoin(cuentasTesoreria, eq(cuentasTesoreria.id, pagosMedios.cuentaTesoreriaId)).where(eq(pagosMedios.pagoId, x.p.id));
    return this.conta.registrar(tx, { sociedadId: x.p.sociedadId, fecha: x.p.fecha, descripcion: `Pago ${x.p.numero ?? ''} a ${x.proveedor}`.replace(/\s+/g, ' '), origen: 'pago', origenId: x.p.id, lineas: asientoDePago({ ...x.p, proveedor: x.proveedor, cuentaBancoId, medios }, m) });
  }

  async anularAsientoDe(tx: Tx, origen: 'factura_compra' | 'pago', id: string) {
    const vivos = await tx.select().from(asientos).where(and(eq(asientos.origen, origen), eq(asientos.origenId, id), eq(asientos.anulado, false)));
    for (const a of vivos) await this.conta.anular(tx, a.id);
  }

  /** Régimen de la RG 830 que rige en una fecha (el verificado con la vigencia más reciente). */
  async regimenVigente(db: Tx, codigo: number, fecha: string) {
    const rs = await db.select().from(regimenesGanancias).where(and(eq(regimenesGanancias.codigo, codigo), eq(regimenesGanancias.verificado, true), lte(regimenesGanancias.vigenteDesde, fecha))).orderBy(desc(regimenesGanancias.vigenteDesde), asc(regimenesGanancias.concepto));
    if (!rs.length) return null;
    const r = rs.filter((x) => x.vigenteDesde === rs[0].vigenteDesde)[0];
    let tramos: { desde: string; hasta: string | null; fijo: string; porcentaje: string }[] = [];
    if (r.escala) {
      const todas = await db.select().from(escalasGanancias).where(and(eq(escalasGanancias.escala, r.escala), lte(escalasGanancias.vigenteDesde, fecha))).orderBy(desc(escalasGanancias.vigenteDesde));
      tramos = todas.filter((t) => t.vigenteDesde === todas[0]?.vigenteDesde);
    }
    return { regimen: r, tramos };
  }

  /**
   * Calcula la retención de Ganancias de un pago: base sin IVA de las facturas que cancela,
   * acumulada con los pagos del mismo mes al mismo proveedor por el mismo régimen.
   */
  async calcularRetencion(db: Tx, proveedorId: string, fecha: string, aplicaciones: { facturaCompraId: string; importe: number }[], excluirPagoId?: string) {
    const [p] = await db.select().from(proveedores).where(eq(proveedores.id, proveedorId));
    if (!p) throw new BadRequestException('Proveedor inexistente');
    if (!p.sujetoRetencion) return { aplica: false as const, motivo: 'Al proveedor no se le retiene Ganancias' };
    if (!p.regimenGanancias) return { aplica: false as const, motivo: 'Falta indicar en el proveedor el concepto (código de régimen de la RG 830)' };
    const v = await this.regimenVigente(db, p.regimenGanancias, fecha);
    if (!v) return { aplica: false as const, motivo: `No hay valores verificados del régimen ${p.regimenGanancias} vigentes al ${fecha}` };
    const fs = aplicaciones.length ? await db.select().from(facturasCompra).where(inArray(facturasCompra.id, aplicaciones.map((a) => a.facturaCompraId))) : [];
    const base = baseSinIva(aplicaciones.map((a) => {
      const f = fs.find((x) => x.id === a.facturaCompraId)!;
      return { importe: a.importe, netoMasNoGravado: f ? Number(f.neto) + Number(f.noGravado) : 0, total: f?.total ?? 0 };
    }));
    const mes = fecha.slice(0, 7);
    const anteriores = (await db.select().from(pagos).where(and(eq(pagos.proveedorId, proveedorId), eq(pagos.anulado, false), eq(pagos.regimenGanancias, p.regimenGanancias), gte(pagos.fecha, `${mes}-01`), lte(pagos.fecha, fecha), ...(excluirPagoId ? [ne(pagos.id, excluirPagoId)] : []))));
    const r = calcularRetencionGanancias({
      regimen: { ...v.regimen, alicuotaInscripto: v.regimen.alicuotaInscripto },
      tramos: v.tramos,
      inscripto: p.inscriptoGanancias,
      excluido: !!p.exclusionGananciasHasta && p.exclusionGananciasHasta >= fecha,
      base,
      basesAnterioresDelMes: anteriores.reduce((a, x) => a + Number(x.baseGanancias ?? 0), 0),
      retenidoEnElMes: anteriores.reduce((a, x) => a + Number(x.retGanancias), 0),
    });
    return {
      aplica: true as const,
      regimen: { codigo: v.regimen.codigo, concepto: v.regimen.concepto, vigenteDesde: v.regimen.vigenteDesde, fuente: v.regimen.fuente },
      inscripto: p.inscriptoGanancias,
      base: base.toFixed(2),
      pagosAnteriores: anteriores.length,
      acumulado: r.acumulado.toFixed(2),
      minimoNoSujeto: r.minimoNoSujeto.toFixed(2),
      sujetoARetencion: r.sujetoARetencion.toFixed(2),
      impuestoDelMes: r.impuestoDelMes.toFixed(2),
      retencion: r.retencion.toFixed(2),
      motivo: r.motivo,
    };
  }

  /** Libro IVA Compras del período, en pesos (las NC restan). */
  async ivaCompras(sociedadId: string, desde: string, hasta: string) {
    const filas = await this.dbs.db
      .select({ f: facturasCompra, proveedor: proveedores.razonSocial, nombre: proveedores.nombre, cuit: proveedores.identificacionFiscal })
      .from(facturasCompra)
      .innerJoin(proveedores, eq(proveedores.id, facturasCompra.proveedorId))
      .where(and(eq(facturasCompra.sociedadId, sociedadId), eq(facturasCompra.anulado, false), gte(sql`coalesce(${facturasCompra.fechaDdjj}, ${facturasCompra.fecha})`, desde), lte(sql`coalesce(${facturasCompra.fechaDdjj}, ${facturasCompra.fecha})`, hasta)))
      .orderBy(asc(facturasCompra.fecha));
    return filas.map(({ f, proveedor, nombre, cuit }) => {
      const s = f.tipo === 'NC' ? -1 : 1;
      const l = (v: string) => new Decimal(v).times(f.tipoCambio).times(s).toFixed(2);
      return { id: f.id, fecha: f.fecha, tipo: f.tipo, letra: f.letra, numero: f.numero, proveedor: proveedor || nombre, cuit: cuit ?? '', neto: l(f.neto), iva: l(f.iva), percepcionIva: l(f.percepcionIva), percepcionIibb: l(f.percepcionIibb), noGravado: l(f.noGravado), total: new Decimal(f.totalLocal).times(s).toFixed(2) };
    });
  }

  /** Retenciones que practicamos al pagar: lo que hay que declarar y depositar en SICORE / SIRE. */
  async retencionesPracticadas(sociedadId: string, desde: string, hasta: string) {
    const filas = await this.dbs.db
      .select({ p: pagos, proveedor: proveedores.razonSocial, nombre: proveedores.nombre, cuit: proveedores.identificacionFiscal })
      .from(pagos)
      .innerJoin(proveedores, eq(proveedores.id, pagos.proveedorId))
      .where(and(eq(pagos.sociedadId, sociedadId), eq(pagos.anulado, false), gte(pagos.fecha, desde), lte(pagos.fecha, hasta)))
      .orderBy(asc(pagos.fecha));
    return filas
      .filter(({ p }) => [p.retGanancias, p.retIva, p.retIibb, p.retSuss].some((v) => Number(v) > 0))
      .map(({ p, proveedor, nombre, cuit }) => ({ id: p.id, fecha: p.fecha, numero: p.numero, proveedor: proveedor || nombre, cuit: cuit ?? '', pagado: p.pagado, ganancias: p.retGanancias, iva: p.retIva, iibb: p.retIibb, suss: p.retSuss }));
  }
}
