import Decimal from 'decimal.js';

/**
 * Copia de 2026 desde APPLYSYS: a partir de las líneas del libro diario exportado arma
 * (1) asientos balanceados para la contabilidad de la app y (2) los comprobantes históricos
 * de ventas y compras, con los mismos importes en pesos que APPLYSYS.
 */

export interface LineaDiarioApplysys {
  fecha: string; // AAAA-MM-DD
  asiento: number;
  cuentaCodigo: string;
  debe: Decimal.Value;
  haber: Decimal.Value;
  tipo: string | null; // Ventas, Cobranzas, Compras, Pagos, Contable, Ajuste Cliente…
  concepto: string | null;
  comprobante: string | null; // Factura Credito, Recibo, Factura Cpra., Orden de Pago…
  numero: string | null;
  razonSocial: string | null;
}

export interface AsientoApplysys {
  fecha: string;
  asiento: number;
  razonSocial: string;
  lineas: LineaDiarioApplysys[];
}

const limpiar = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const saldo = (ls: LineaDiarioApplysys[]) => ls.reduce((a, l) => a.plus(l.debe).minus(l.haber), new Decimal(0));

/**
 * Agrupa el diario por asiento de APPLYSYS, fecha y razón social (un comprobante por grupo, en la práctica).
 * Los grupos que no balancean se juntan con los demás desbalanceados del mismo asiento y fecha.
 */
export function agruparDiario(lineas: LineaDiarioApplysys[]): AsientoApplysys[] {
  const grupos = new Map<string, AsientoApplysys>();
  for (const l of lineas) {
    const k = `${l.asiento}|${l.fecha}|${limpiar(l.razonSocial)}`;
    const g = grupos.get(k) ?? { fecha: l.fecha, asiento: l.asiento, razonSocial: limpiar(l.razonSocial), lineas: [] };
    g.lineas.push(l);
    grupos.set(k, g);
  }
  const ok: AsientoApplysys[] = [];
  const sueltos = new Map<string, AsientoApplysys>();
  for (const g of grupos.values()) {
    if (saldo(g.lineas).abs().lte(0.01)) {
      ok.push(g);
      continue;
    }
    const k = `${g.asiento}|${g.fecha}`;
    const s = sueltos.get(k) ?? { fecha: g.fecha, asiento: g.asiento, razonSocial: '', lineas: [] };
    s.lineas.push(...g.lineas);
    s.razonSocial = s.razonSocial || g.razonSocial;
    sueltos.set(k, s);
  }
  for (const s of sueltos.values()) {
    if (saldo(s.lineas).abs().gt(0.01)) throw new Error(`El asiento ${s.asiento} del ${s.fecha} de APPLYSYS no balancea`);
    ok.push(s);
  }
  return ok.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.asiento - b.asiento || a.razonSocial.localeCompare(b.razonSocial));
}

/** Número de APPLYSYS (700000265, 100100000109) a punto de venta y número: 0007-00000265, 1001-00000109. */
export function numeroComprobante(n: string | number | null | undefined): string {
  const s = String(n ?? '').replace(/\D/g, '');
  if (s.length <= 8) return s ? `0000-${s.padStart(8, '0')}` : '';
  return `${s.slice(0, -8).padStart(4, '0')}-${s.slice(-8)}`;
}

/** Cuentas de APPLYSYS que usa la copia (plan de Pizquiz). */
export const CUENTAS_APPLYSYS = {
  deudores: '1131',
  ventas: '411',
  ivaDebito: '21711',
  difCambio: '421',
  proveedores: '21111',
  ivaCredito: '11411',
  percepcionIva: '11413',
  percepcionIibb: ['11532', '11535', '11536'],
  retGanancias: '11512',
  retIva: '11412',
  retIibb: '11533',
  retSuss: '11541',
} as const;

/** Cuentas de pasivo que APPLYSYS lleva por proveedor: proveedores, tarjetas, cargas sociales, sueldos e impuestos a pagar.
 * Quedan afuera otras deudas (213x: préstamos, accionistas, provisiones), adelantos de clientes, IVA débito y retenciones a depositar. */
/**
 * Proveedores que APPLYSYS lleva en su propia cuenta de pasivo (sueldos, cargas sociales, retenciones de Ganancias).
 * En sus asientos la factura es lo que se acredita en esa cuenta y el pago lo que se debita, aunque la misma
 * factura también debite la cuenta (AFIP: pasa al proveedor las retenciones practicadas en las órdenes de pago).
 */
export const CUENTA_PROPIA_PROVEEDOR: Record<string, string> = { SUELDOSPQ: '21611', 'CARGAS SOCIALES PQ': '2141', 'AFIP RET GCIAS PQ': '21713' };
const cuentaPropia = (razon: string | null | undefined) => CUENTA_PROPIA_PROVEEDOR[(razon ?? '').replace(/\s+/g, ' ').trim().toUpperCase()];
export const esDeudaProveedor = (codigo: string) => codigo.startsWith('21') && !codigo.startsWith('213') && !['2114', '2119', '21711', '21713'].includes(codigo);

export type TipoComprobanteVenta = 'FC' | 'NC' | 'ND';

export interface VentaHistorica {
  fecha: string;
  razonSocial: string;
  tipo: TipoComprobanteVenta;
  letra: string | null;
  numero: string;
  neto: Decimal;
  iva: Decimal;
  total: Decimal;
  detalle: string;
}

export interface CobroHistorico {
  fecha: string;
  razonSocial: string;
  numero: string | null;
  recibido: Decimal;
  retIva: Decimal;
  retGanancias: Decimal;
  retSuss: Decimal;
  retIibb: Decimal;
  total: Decimal;
}

export interface CompraHistorica {
  fecha: string;
  razonSocial: string;
  tipo: 'FC' | 'NC' | 'ND';
  letra: string | null;
  numero: string;
  neto: Decimal;
  iva: Decimal;
  percepcionIva: Decimal;
  percepcionIibb: Decimal;
  noGravado: Decimal;
  total: Decimal;
  /** Importe por cuenta de gasto (código de APPLYSYS). */
  gastos: { cuentaCodigo: string; importe: Decimal }[];
  detalle: string;
}

export interface PagoHistorico {
  fecha: string;
  razonSocial: string;
  numero: string | null;
  pagado: Decimal;
  /** De qué cuentas salió la plata (banco, caja o cheque), como las formas de pago de APPLYSYS. */
  medios: { cuentaCodigo: string; importe: Decimal; forma: 'transferencia' | 'cheque_propio' | 'cheque_tercero' | 'efectivo' }[];
  retenciones: Decimal;
  total: Decimal;
}

export interface Historicos {
  ventas: VentaHistorica[];
  cobros: CobroHistorico[];
  compras: CompraHistorica[];
  pagos: PagoHistorico[];
  /** Saldo de 2025 de Deudores por ventas (deudor) y de Proveedores (acreedor), consolidado en la apertura. */
  aperturaDeudores: Decimal;
  aperturaProveedores: Decimal;
}

const suma = (ls: LineaDiarioApplysys[], codigos: readonly string[] | string, lado: 'debe' | 'haber' | 'neto') =>
  ls
    .filter((l) => (typeof codigos === 'string' ? l.cuentaCodigo === codigos : codigos.includes(l.cuentaCodigo)))
    .reduce((a, l) => (lado === 'debe' ? a.plus(l.debe) : lado === 'haber' ? a.plus(l.haber) : a.plus(l.debe).minus(l.haber)), new Decimal(0));

/** Letra del comprobante: la última A, B, C o E suelta del nombre (en "N/C Credito A" la C es de nota de crédito). */
function letraDe(comprobante: string, concepto: string) {
  for (const texto of [comprobante, concepto]) {
    const letras = [...texto.matchAll(/(?<![/\w])([ABCE])(?![/\w])/g)].map((m) => m[1]);
    if (letras.length) return letras.at(-1)!;
  }
  return null;
}

function tipoVenta(comprobante: string): TipoComprobanteVenta {
  if (/cr[ée]dito/i.test(comprobante) && /^n\/?c|n\/cr/i.test(comprobante)) return 'NC';
  if (/^n\/?d|n\/d[ée]b|d[ée]bito/i.test(comprobante)) return 'ND';
  return 'FC';
}

function tipoCompra(comprobante: string): 'FC' | 'NC' | 'ND' {
  if (/cr[ée]dito/i.test(comprobante)) return 'NC';
  if (/d[ée]bito/i.test(comprobante)) return 'ND';
  return 'FC';
}

/**
 * Arma los comprobantes históricos a partir de los asientos de APPLYSYS. Cada grupo que mueve Deudores por ventas
 * es una factura/nota (al debe o haber según el tipo) o un recibo; cada grupo que mueve Proveedores es una
 * factura/nota de compra o una orden de pago. Los saldos de apertura se cargan como un comprobante de saldo inicial.
 */
export function historicosDelDiario(asientos: AsientoApplysys[]): Historicos {
  const C = CUENTAS_APPLYSYS;
  const r: Historicos = { ventas: [], cobros: [], compras: [], pagos: [], aperturaDeudores: new Decimal(0), aperturaProveedores: new Decimal(0) };
  for (const a of asientos) {
    const ls = a.lineas;
    const deudores = ls.filter((l) => l.cuentaCodigo === C.deudores);
    const comp = limpiar(deudores[0]?.comprobante ?? ls.find((l) => l.comprobante)?.comprobante);
    const concepto = limpiar(deudores[0]?.concepto ?? ls[0]?.concepto);
    const numeroCrudo = deudores[0]?.numero ?? null;
    const apertura = /apertura/i.test(concepto);

    // Apertura: APPLYSYS trae el saldo de 2025 consolidado (sin cliente ni proveedor). Se informa aparte y los
    // saldos por cliente y proveedor se cargan con los pendientes que muestra APPLYSYS.
    if (apertura) {
      r.aperturaDeudores = r.aperturaDeudores.plus(suma(ls, C.deudores, 'neto'));
      r.aperturaProveedores = r.aperturaProveedores.plus(suma(ls, C.proveedores, 'neto').neg());
      continue;
    }

    // ── Ventas ──
    if (deudores.length) {
      const neto = suma(ls, C.deudores, 'neto');
      if (/recibo/i.test(`${comp} ${concepto}`) || (neto.lt(0) && !/cr[ée]dito/i.test(comp) && /cobranza/i.test(deudores[0].tipo ?? ''))) {
        const total = neto.neg();
        const retGanancias = suma(ls, C.retGanancias, 'debe');
        const retIva = suma(ls, C.retIva, 'debe');
        const retSuss = suma(ls, C.retSuss, 'debe');
        const retIibb = suma(ls, C.retIibb, 'debe');
        const numero = deudores.find((d) => d.numero)?.numero ?? null;
        r.cobros.push({ fecha: a.fecha, razonSocial: a.razonSocial, numero: numero ? `RC-${numero}` : null, recibido: total.minus(retGanancias).minus(retIva).minus(retSuss).minus(retIibb), retIva, retGanancias, retSuss, retIibb, total });
        continue;
      }
      // El signo manda: lo que baja la deuda del cliente es nota de crédito, aunque APPLYSYS lo llame distinto
      const tipo = neto.lt(0) ? 'NC' : tipoVenta(comp) === 'ND' ? 'ND' : 'FC';
      const iva = suma(ls, C.ivaDebito, 'neto').abs();
      const total = neto.abs();
      r.ventas.push({ fecha: a.fecha, razonSocial: a.razonSocial, tipo, letra: letraDe(comp, concepto) ?? 'A', numero: numeroComprobante(numeroCrudo) || `AJ-${a.fecha}-${a.asiento}`, neto: total.minus(iva), iva, total, detalle: [concepto, comp].filter(Boolean).join(' · ') });
      continue;
    }

    // ── Compras ── (deuda con proveedores: 21111 y otros pasivos que APPLYSYS lleva por proveedor, como sueldos o AFIP)
    const propia = cuentaPropia(a.razonSocial);
    const esDeuda = (c: string) => esDeudaProveedor(c) || c === propia;
    const deuda = ls.filter((l) => esDeuda(l.cuentaCodigo));
    const compC = limpiar(deuda[0]?.comprobante ?? ls.find((l) => l.comprobante)?.comprobante);
    const tipoAsiento = limpiar(deuda[0]?.tipo);
    if (deuda.length && (/^(compras|pagos|ajuste proveedor)$/i.test(tipoAsiento) || /cpra|billing|orden de pago/i.test(compC) || deuda.some((l) => l.cuentaCodigo === C.proveedores))) {
      const conceptoC = limpiar(deuda[0].concepto);
      const esPago = /orden de pago|pago/i.test(`${compC} ${conceptoC} ${tipoAsiento}`) && !/cr[ée]dito/i.test(compC);
      const debe = deuda.reduce((x, l) => x.plus(l.debe), new Decimal(0));
      const haber = deuda.reduce((x, l) => x.plus(l.haber), new Decimal(0));
      // debe: pago o nota de crédito. Con cuenta propia, la factura es solo lo acreditado y el pago solo lo debitado
      const neto = !propia ? debe.minus(haber) : esPago ? debe : haber.gt(0) ? haber.neg() : debe;
      const numeroC = deuda.find((p) => p.numero)?.numero ?? null;
      if (esPago && neto.gt(0)) {
        const retenciones = ls.filter((l) => !esDeuda(l.cuentaCodigo) && new Decimal(l.haber).gt(0) && /^(115|217)/.test(l.cuentaCodigo)).reduce((x, l) => x.plus(l.haber), new Decimal(0));
        // Lo acreditado que no es deuda ni retención es de dónde salió la plata
        const medios = ls
          .filter((l) => !esDeuda(l.cuentaCodigo) && new Decimal(l.haber).gt(l.debe) && !/^(115|217)/.test(l.cuentaCodigo))
          .map((l) => {
            const comp = limpiar(l.comprobante);
            const forma = /terceros/i.test(comp) ? 'cheque_tercero' : /cheque/i.test(comp) ? 'cheque_propio' : l.cuentaCodigo.startsWith('111') && !/trans/i.test(comp) ? 'efectivo' : 'transferencia';
            return { cuentaCodigo: l.cuentaCodigo, importe: new Decimal(l.haber).minus(l.debe), forma } as const;
          });
        r.pagos.push({ fecha: a.fecha, razonSocial: a.razonSocial, numero: numeroC ? `OP-${numeroC}` : null, pagado: neto.minus(retenciones), retenciones, total: neto, medios });
        continue;
      }
      const tipo = neto.gt(0) ? 'NC' : tipoCompra(compC) === 'ND' ? 'ND' : 'FC';
      const total = neto.abs();
      const iva = suma(ls, C.ivaCredito, 'neto').abs();
      const percepcionIva = suma(ls, C.percepcionIva, 'neto').abs();
      const percepcionIibb = suma(ls, C.percepcionIibb, 'neto').abs();
      const fiscales: string[] = [C.ivaCredito, C.percepcionIva, ...C.percepcionIibb];
      const porCuenta = new Map<string, Decimal>();
      // Con cuenta propia, lo debitado en esa cuenta dentro de la factura es parte del gasto (retenciones que pasan a AFIP)
      for (const l of ls.filter((x) => (!esDeuda(x.cuentaCodigo) || (propia === x.cuentaCodigo && new Decimal(x.debe).gt(0) && haber.gt(0))) && !fiscales.includes(x.cuentaCodigo))) porCuenta.set(l.cuentaCodigo, (porCuenta.get(l.cuentaCodigo) ?? new Decimal(0)).plus(l.debe).minus(l.haber));
      const gastos = [...porCuenta].map(([cuentaCodigo, v]) => ({ cuentaCodigo, importe: v.abs() })).filter((g) => g.importe.gt(0));
      const netoGastos = total.minus(iva).minus(percepcionIva).minus(percepcionIibb);
      r.compras.push({
        fecha: a.fecha,
        razonSocial: a.razonSocial,
        tipo,
        letra: letraDe(compC, conceptoC),
        numero: numeroComprobante(numeroC) || `AJ-${a.fecha}-${a.asiento}`,
        neto: iva.gt(0) ? netoGastos : new Decimal(0),
        iva,
        percepcionIva,
        percepcionIibb,
        noGravado: iva.gt(0) ? new Decimal(0) : netoGastos,
        total,
        gastos,
        detalle: [conceptoC, compC].filter(Boolean).join(' · '),
      });
    }
  }
  return r;
}

/**
 * Aplica cobros (o pagos) a comprobantes de la misma contraparte, del más viejo al más nuevo, hasta donde alcance.
 * Devuelve las aplicaciones como pares de índices con su importe.
 */
export function aplicarPorAntiguedad(documentos: { fecha: string; total: Decimal.Value; signo: 1 | -1 }[], pagos: { fecha: string; total: Decimal.Value }[]): { documento: number; pago: number; importe: Decimal }[] {
  const saldo = documentos.map((d) => new Decimal(d.total).times(d.signo));
  // Las notas de crédito restan del documento más viejo con saldo
  const orden = documentos.map((d, i) => ({ ...d, i })).sort((a, b) => a.fecha.localeCompare(b.fecha));
  for (const nc of orden.filter((d) => d.signo === -1)) {
    let resto = new Decimal(nc.total);
    for (const d of orden.filter((x) => x.signo === 1)) {
      if (resto.lte(0)) break;
      const v = Decimal.min(resto, saldo[d.i]);
      if (v.lte(0)) continue;
      saldo[d.i] = saldo[d.i].minus(v);
      saldo[nc.i] = saldo[nc.i].plus(v);
      resto = resto.minus(v);
    }
  }
  const r: { documento: number; pago: number; importe: Decimal }[] = [];
  pagos
    .map((p, i) => ({ ...p, i }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .forEach((p) => {
      let resto = new Decimal(p.total);
      for (const d of orden.filter((x) => x.signo === 1)) {
        if (resto.lte(0.005)) break;
        const v = Decimal.min(resto, saldo[d.i]);
        if (v.lte(0)) continue;
        saldo[d.i] = saldo[d.i].minus(v);
        resto = resto.minus(v);
        r.push({ documento: d.i, pago: p.i, importe: v.toDecimalPlaces(2) });
      }
    });
  return r;
}
