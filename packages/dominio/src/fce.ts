import Decimal from 'decimal.js';

/**
 * Factura de Crédito Electrónica MiPyME (FCE). Es obligatoria cuando el cliente es una gran empresa
 * obligada a recibirla y el total del comprobante en pesos llega al monto mínimo vigente.
 * Fuente: micrositio de FCE de ARCA. El mínimo lo actualiza la Secretaría de Industria cada año.
 */
export const MINIMOS_FCE: { desde: string; monto: number; norma: string }[] = [
  { desde: '2025-04-11', monto: 3_958_316, norma: 'actualización de abril de 2025' },
  { desde: '2026-04-14', monto: 5_549_862, norma: 'Resolución 1/2026 de la Secretaría de Industria' },
];

/** Monto mínimo de FCE vigente a una fecha (AAAA-MM-DD). */
export function minimoFce(fecha: string) {
  const vigente = [...MINIMOS_FCE].reverse().find((m) => m.desde <= fecha);
  return vigente ?? MINIMOS_FCE[0];
}

export interface DatosFce {
  /** El cliente es gran empresa obligada a recibir FCE (marca en el cliente, o consulta a ARCA). */
  recibeFce: boolean;
  /** Motivo por el que el cliente no acepta FCE aunque esté obligado (cuestiones impositivas propias). */
  motivoSinFce?: string | null;
  totalLocal: Decimal.Value;
  fecha: string;
}

/** Propone si el comprobante va como FCE MiPyME o como factura común, con el motivo para mostrar. */
export function propuestaFce(d: DatosFce): { fce: boolean; motivo: string } {
  if (!d.recibeFce) return { fce: false, motivo: 'El cliente no está marcado como gran empresa que recibe FCE' };
  if (d.motivoSinFce) return { fce: false, motivo: `El cliente no acepta FCE: ${d.motivoSinFce}` };
  const m = minimoFce(d.fecha);
  const total = new Decimal(d.totalLocal);
  if (total.lt(m.monto)) return { fce: false, motivo: `El total ($ ${total.toFixed(2)}) no llega al mínimo de FCE de $ ${m.monto} (${m.norma})` };
  return { fce: true, motivo: `Gran empresa y el total llega al mínimo de $ ${m.monto} (${m.norma})` };
}

/** Leyenda del tipo de cambio que va en la factura, como la usa Octupus: `TC BNA DIVISA VENTA $1629.00| 11/12/2026`. */
export function leyendaTipoCambio(valor: Decimal.Value, fechaCotizacion: string) {
  const [a, m, d] = fechaCotizacion.split('-');
  return `TC BNA DIVISA VENTA $${new Decimal(valor).toFixed(2)}| ${d}/${m}/${a}`;
}
