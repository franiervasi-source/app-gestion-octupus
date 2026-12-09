import Decimal from 'decimal.js';

export const MONEDAS = ['ARS', 'USD', 'MXN', 'COP'] as const;
export type CodigoMoneda = (typeof MONEDAS)[number];

export interface Cotizacion {
  fecha: string; // AAAA-MM-DD
  moneda: CodigoMoneda; // moneda que se cotiza (ej. USD)
  monedaBase: CodigoMoneda; // en qué se expresa (ej. ARS)
  tipo: string; // BNA_VENDEDOR, BNA_COMPRADOR, CCL, DOF...
  valor: Decimal.Value; // unidades de monedaBase por 1 unidad de moneda
}

/**
 * Busca la cotización vigente a una fecha: la última con fecha <= a la pedida.
 * Las cotizaciones nunca se pisan: el tipo de cambio es una serie histórica.
 */
export function cotizacionVigente(cotizaciones: Cotizacion[], moneda: CodigoMoneda, monedaBase: CodigoMoneda, tipo: string, fecha: string): Cotizacion | undefined {
  let mejor: Cotizacion | undefined;
  for (const c of cotizaciones) {
    if (c.moneda !== moneda || c.monedaBase !== monedaBase || c.tipo !== tipo || c.fecha > fecha) continue;
    if (!mejor || c.fecha > mejor.fecha) mejor = c;
  }
  return mejor;
}

/** Convierte un importe con una cotización (directa o inversa). */
export function convertir(importe: Decimal.Value, desde: CodigoMoneda, hacia: CodigoMoneda, cotizacion?: Cotizacion): Decimal {
  if (desde === hacia) return new Decimal(importe);
  if (!cotizacion) throw new Error(`Falta tipo de cambio ${desde}→${hacia}`);
  if (cotizacion.moneda === desde && cotizacion.monedaBase === hacia) return new Decimal(importe).times(cotizacion.valor);
  if (cotizacion.moneda === hacia && cotizacion.monedaBase === desde) return new Decimal(importe).div(cotizacion.valor);
  throw new Error('La cotización no corresponde a esas monedas');
}

/** Redondeo bancario a 2 decimales para mostrar y guardar montos. */
export function redondear(importe: Decimal.Value, decimales = 2): Decimal {
  return new Decimal(importe).toDecimalPlaces(decimales, Decimal.ROUND_HALF_EVEN);
}
