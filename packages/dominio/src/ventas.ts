import Decimal from 'decimal.js';

/**
 * Reglas de facturación y cobranzas (reemplazan al Tablero de facturación).
 * Los saldos se llevan en la moneda local de la sociedad (ARS en Argentina):
 * una factura en USD se emite a un tipo de cambio y se cobra en pesos a otro;
 * la diferencia se documenta con una nota de débito o de crédito.
 */

/** Diferencia en moneda local que se considera cero (redondeos de cobro). */
export const TOLERANCIA_SALDO = 1;

export type TipoComprobante = 'FC' | 'NC' | 'ND';

export interface ComprobanteVenta {
  id: string;
  tipo: TipoComprobante;
  fecha: string; // AAAA-MM-DD
  vencimiento: string | null;
  moneda: string;
  totalMoneda: Decimal.Value;
  totalLocal: Decimal.Value;
  /** Para NC y ND: la factura a la que ajusta. */
  aplicaA: string | null;
  anulado: boolean;
}

export interface AplicacionCobro {
  comprobanteId: string;
  /** Importe cancelado en moneda local, retenciones incluidas. */
  importe: Decimal.Value;
  fecha: string;
}

export type EstadoFactura = 'anulada' | 'a_cobrar' | 'vencida' | 'saldada' | 'falta_nd' | 'saldo_pendiente';

export interface FacturaConSaldo {
  factura: ComprobanteVenta;
  notasCredito: ComprobanteVenta[];
  notasDebito: ComprobanteVenta[];
  /** Factura + ND − NC, en moneda local. */
  totalAjustado: Decimal;
  cobrado: Decimal;
  saldo: Decimal;
  /** Fecha del último cobro aplicado, si hubo. */
  fechaCobro: string | null;
  estado: EstadoFactura;
}

export const ESTADOS_FACTURA: Record<EstadoFactura, string> = {
  anulada: 'Anulada',
  a_cobrar: 'A cobrar',
  vencida: 'Vencida',
  saldada: 'Cobrada',
  falta_nd: 'Cobrada, falta ND por diferencia de cambio',
  saldo_pendiente: 'Cobro parcial o falta NC',
};

/**
 * Agrupa cada factura con sus notas y cobros y calcula saldo y estado.
 * Los cobros pueden aplicarse a la factura o a sus notas de débito.
 */
export function facturasConSaldo(comprobantes: ComprobanteVenta[], aplicaciones: AplicacionCobro[], hoy: string): FacturaConSaldo[] {
  const facturas = comprobantes.filter((c) => c.tipo === 'FC');
  const grupoDe = new Map<string, string>();
  for (const f of facturas) grupoDe.set(f.id, f.id);
  for (const c of comprobantes) if (c.tipo !== 'FC' && c.aplicaA) grupoDe.set(c.id, c.aplicaA);

  return facturas.map((f) => {
    const notas = comprobantes.filter((c) => c.tipo !== 'FC' && c.aplicaA === f.id && !c.anulado);
    const nc = notas.filter((n) => n.tipo === 'NC');
    const nd = notas.filter((n) => n.tipo === 'ND');
    const apls = aplicaciones.filter((a) => grupoDe.get(a.comprobanteId) === f.id);
    const totalAjustado = new Decimal(f.totalLocal).plus(suma(nd.map((n) => n.totalLocal))).minus(suma(nc.map((n) => n.totalLocal)));
    const cobrado = suma(apls.map((a) => a.importe));
    const saldo = f.anulado ? new Decimal(0) : totalAjustado.minus(cobrado);
    const fechaCobro = apls.map((a) => a.fecha).sort().at(-1) ?? null;
    return { factura: f, notasCredito: nc, notasDebito: nd, totalAjustado, cobrado, saldo, fechaCobro, estado: estadoFactura(f, saldo, cobrado, hoy) };
  });
}

function estadoFactura(f: ComprobanteVenta, saldo: Decimal, cobrado: Decimal, hoy: string): EstadoFactura {
  if (f.anulado) return 'anulada';
  if (saldo.abs().lte(TOLERANCIA_SALDO)) return 'saldada';
  if (saldo.lt(0)) return 'falta_nd';
  if (cobrado.gt(0)) return 'saldo_pendiente';
  return f.vencimiento && f.vencimiento < hoy ? 'vencida' : 'a_cobrar';
}

export type EstadoCuota = 'cobrada' | 'a_cobrar' | 'vencida' | 'a_facturar' | 'futura' | 'sin_monto';

export const ESTADOS_CUOTA: Record<EstadoCuota, string> = {
  cobrada: 'Cobrada',
  a_cobrar: 'Facturada, a cobrar',
  vencida: 'Facturada y vencida',
  a_facturar: 'Pendiente de facturar',
  futura: 'Por facturar',
  sin_monto: 'Sin monto',
};

/** Orden de prioridad para mostrar: lo que pide acción primero. */
export const PRIORIDAD_CUOTA: EstadoCuota[] = ['vencida', 'a_facturar', 'a_cobrar', 'futura', 'sin_monto', 'cobrada'];

/**
 * Estado de una cuota del plan de facturación (una fila del Gantt).
 * periodo: primer día del mes de servicio. Una cuota sin factura del mes actual
 * o anterior está pendiente de facturar; la de un mes futuro, por facturar.
 */
export function estadoCuota(cuota: { periodo: string; total: Decimal.Value | null }, facturas: FacturaConSaldo[], hoy: string): EstadoCuota {
  const vivas = facturas.filter((f) => f.estado !== 'anulada');
  if (!vivas.length) {
    if (cuota.total === null || new Decimal(cuota.total).lte(0)) return 'sin_monto';
    return cuota.periodo.slice(0, 7) > hoy.slice(0, 7) ? 'futura' : 'a_facturar';
  }
  if (vivas.every((f) => f.estado === 'saldada' || f.estado === 'falta_nd')) return 'cobrada';
  if (vivas.some((f) => f.estado === 'vencida')) return 'vencida';
  return 'a_cobrar';
}

export interface CobroEsperado {
  origen: 'factura' | 'cuota';
  referencia: string;
  clienteId: string;
  moneda: string;
  importe: Decimal;
  fechaEsperada: string;
  /** Ya pasó la fecha esperada y no se cobró. */
  atrasado: boolean;
}

/**
 * Cobranza proyectada: facturas con saldo a cobrar (en la moneda de la factura,
 * en proporción al saldo) y cuotas todavía sin facturar (fecha del período + plazo de pago).
 */
export function cobranzaProyectada(
  facturas: (FacturaConSaldo & { clienteId: string; plazoDias: number })[],
  cuotasSinFacturar: { id: string; clienteId: string; periodo: string; moneda: string; total: Decimal.Value; plazoDias: number }[],
  hoy: string,
): CobroEsperado[] {
  const out: CobroEsperado[] = [];
  for (const f of facturas) {
    if (!['a_cobrar', 'vencida', 'saldo_pendiente'].includes(f.estado) || f.saldo.lte(TOLERANCIA_SALDO)) continue;
    const proporcion = f.totalAjustado.gt(0) ? Decimal.min(1, f.saldo.div(f.totalAjustado)) : new Decimal(1);
    const fechaEsperada = f.factura.vencimiento ?? sumarDias(f.factura.fecha, f.plazoDias);
    out.push({ origen: 'factura', referencia: f.factura.id, clienteId: f.clienteId, moneda: f.factura.moneda, importe: new Decimal(f.factura.totalMoneda).times(proporcion).toDecimalPlaces(2), fechaEsperada, atrasado: fechaEsperada < hoy });
  }
  for (const c of cuotasSinFacturar) {
    if (new Decimal(c.total).lte(0)) continue;
    const fechaEsperada = sumarDias(c.periodo, c.plazoDias);
    out.push({ origen: 'cuota', referencia: c.id, clienteId: c.clienteId, moneda: c.moneda, importe: new Decimal(c.total), fechaEsperada, atrasado: fechaEsperada < hoy });
  }
  return out.sort((a, b) => a.fechaEsperada.localeCompare(b.fechaEsperada));
}

/**
 * Lo que falta cobrar de una factura en su moneda (ej. dólares), en proporción al saldo en pesos.
 * En Argentina se factura en dólares y el cliente paga en pesos al tipo de cambio del día anterior al pago.
 */
export function pendienteEnMoneda(f: FacturaConSaldo): Decimal {
  if (f.saldo.lte(0) || f.totalAjustado.lte(0)) return new Decimal(0);
  return new Decimal(f.factura.totalMoneda).times(Decimal.min(1, f.saldo.div(f.totalAjustado))).toDecimalPlaces(2);
}

/** Pesos que corresponde cobrar por un saldo en dólares al tipo de cambio del día anterior al pago. */
export function importeAlCobrar(pendiente: Decimal.Value, tcDiaAnterior: Decimal.Value): Decimal {
  return new Decimal(pendiente).times(tcDiaAnterior).toDecimalPlaces(2);
}

/** Retenciones sufridas en un cobro: lo que el cliente descontó y paga a la AFIP/ARCA o al fisco provincial. */
export interface Retenciones {
  iva: Decimal.Value;
  ganancias: Decimal.Value;
  suss: Decimal.Value;
  iibb: Decimal.Value;
}

/** Lo que cancela un cobro = lo recibido + las retenciones. */
export function totalCancelado(recibido: Decimal.Value, r: Retenciones): Decimal {
  return new Decimal(recibido).plus(r.iva).plus(r.ganancias).plus(r.suss).plus(r.iibb);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const suma = (vs: Decimal.Value[]) => vs.reduce<Decimal>((a, v) => a.plus(v), new Decimal(0));

/** Alícuotas de IVA vigentes en Argentina (en %). */
export const ALICUOTAS_IVA = [0, 2.5, 5, 10.5, 21, 27] as const;

/**
 * Meses en que se factura un contrato, de `desde` a `hasta` (AAAA-MM, inclusive), cada `cadaMeses`
 * (1 mensual, 2 bimestral, 3 trimestral, 6 semestral, 12 anual). Devuelve el primer día de cada mes.
 */
export function periodosDeContrato(desde: string, hasta: string, cadaMeses = 1): string[] {
  if (!/^\d{4}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}$/.test(hasta)) throw new Error('Los meses van como AAAA-MM');
  if (!Number.isInteger(cadaMeses) || cadaMeses < 1) throw new Error('La frecuencia tiene que ser de al menos un mes');
  const aIndice = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
  const ini = aIndice(desde);
  const fin = aIndice(hasta);
  if (fin < ini) throw new Error('El mes de fin es anterior al de inicio');
  if (fin - ini > 120) throw new Error('Un contrato puede durar como máximo 10 años');
  const r: string[] = [];
  for (let i = ini; i <= fin; i += cadaMeses) r.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`);
  return r;
}

/** IVA y total de un neto con una alícuota (redondeado a centavos). */
export function ivaDe(neto: Decimal.Value, alicuota: number): { iva: Decimal; total: Decimal } {
  const iva = new Decimal(neto).mul(alicuota).div(100).toDecimalPlaces(2);
  return { iva, total: new Decimal(neto).plus(iva) };
}
