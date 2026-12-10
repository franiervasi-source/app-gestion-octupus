import Decimal from 'decimal.js';

/**
 * Retención del Impuesto a las Ganancias, régimen general (RG 830, Anexo VIII).
 * Se acumulan los pagos del mes calendario al mismo proveedor por el mismo concepto,
 * se descuenta el monto no sujeto, se aplica la alícuota o la escala y se restan
 * las retenciones ya practicadas en el mes. Si lo que resulta es menor a la retención
 * mínima, no se retiene (y queda para el próximo pago del mes).
 */

export interface Regimen {
  codigo: number;
  concepto: string;
  alicuotaInscripto: Decimal.Value | null; // null = escala
  escala: string | null;
  alicuotaNoInscripto: Decimal.Value;
  minimoNoSujeto: Decimal.Value;
  retencionMinimaInscripto: Decimal.Value;
  retencionMinimaNoInscripto: Decimal.Value;
}

export interface Tramo {
  desde: Decimal.Value;
  hasta: Decimal.Value | null;
  fijo: Decimal.Value;
  porcentaje: Decimal.Value; // 0.05 = 5 %
}

/** Impuesto según una escala progresiva: fijo del tramo + % sobre el excedente. */
export function impuestoPorEscala(base: Decimal.Value, tramos: Tramo[]): Decimal {
  const b = new Decimal(base);
  if (b.lte(0)) return new Decimal(0);
  const ordenados = [...tramos].sort((x, y) => new Decimal(x.desde).cmp(y.desde));
  const t = ordenados.filter((x) => b.gt(x.desde) || new Decimal(x.desde).isZero()).at(-1)!;
  return new Decimal(t.fijo).plus(b.minus(t.desde).times(t.porcentaje)).toDecimalPlaces(2);
}

export interface EntradaRetencion {
  regimen: Regimen;
  tramos: Tramo[];
  inscripto: boolean;
  excluido: boolean;
  /** Base de este pago (sin IVA). */
  base: Decimal.Value;
  /** Bases de los pagos anteriores del mismo mes, proveedor y régimen. */
  basesAnterioresDelMes: Decimal.Value;
  /** Retenciones de Ganancias ya practicadas en el mes, mismo proveedor y régimen. */
  retenidoEnElMes: Decimal.Value;
}

export interface ResultadoRetencion {
  retencion: Decimal;
  acumulado: Decimal;
  minimoNoSujeto: Decimal;
  sujetoARetencion: Decimal;
  impuestoDelMes: Decimal;
  motivo: string;
}

export function calcularRetencionGanancias(e: EntradaRetencion): ResultadoRetencion {
  const cero = new Decimal(0);
  const acumulado = new Decimal(e.base).plus(e.basesAnterioresDelMes);
  if (e.excluido) return { retencion: cero, acumulado, minimoNoSujeto: cero, sujetoARetencion: cero, impuestoDelMes: cero, motivo: 'Tiene certificado de exclusión vigente' };
  const r = e.regimen;
  // A los no inscriptos no se les descuenta el mínimo no sujeto (nota a del Anexo VIII)
  const minimo = e.inscripto ? new Decimal(r.minimoNoSujeto) : cero;
  const sujeto = Decimal.max(0, acumulado.minus(minimo));
  let impuesto: Decimal;
  if (!e.inscripto) impuesto = sujeto.times(r.alicuotaNoInscripto);
  else if (r.alicuotaInscripto === null) impuesto = impuestoPorEscala(sujeto, e.tramos);
  else impuesto = sujeto.times(r.alicuotaInscripto);
  impuesto = impuesto.toDecimalPlaces(2);
  const aRetener = Decimal.max(0, impuesto.minus(e.retenidoEnElMes)).toDecimalPlaces(2);
  const minimaRet = new Decimal(e.inscripto ? r.retencionMinimaInscripto : r.retencionMinimaNoInscripto);
  if (aRetener.gt(0) && aRetener.lt(minimaRet))
    return { retencion: cero, acumulado, minimoNoSujeto: minimo, sujetoARetencion: sujeto, impuestoDelMes: impuesto, motivo: `La retención (${aRetener.toFixed(2)}) es menor a la mínima de ${minimaRet.toFixed(2)}` };
  if (sujeto.isZero()) return { retencion: cero, acumulado, minimoNoSujeto: minimo, sujetoARetencion: sujeto, impuestoDelMes: impuesto, motivo: `Lo pagado en el mes no supera el mínimo no sujeto de ${minimo.toFixed(2)}` };
  return { retencion: aRetener, acumulado, minimoNoSujeto: minimo, sujetoARetencion: sujeto, impuestoDelMes: impuesto, motivo: e.inscripto ? (r.alicuotaInscripto === null ? 'Según escala' : `${new Decimal(r.alicuotaInscripto).times(100).toString()} % sobre lo que supera el mínimo`) : `No inscripto: ${new Decimal(r.alicuotaNoInscripto).times(100).toString()} %` };
}

/** Base de un pago sin IVA: lo aplicado a cada factura en proporción a su neto + no gravado sobre el total. */
export function baseSinIva(aplicaciones: { importe: Decimal.Value; netoMasNoGravado: Decimal.Value; total: Decimal.Value }[]): Decimal {
  return aplicaciones.reduce((a, x) => a.plus(new Decimal(x.total).isZero() ? 0 : new Decimal(x.importe).times(x.netoMasNoGravado).div(x.total)), new Decimal(0)).toDecimalPlaces(2);
}
