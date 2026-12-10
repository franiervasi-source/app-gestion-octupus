import Decimal from 'decimal.js';

/**
 * Contabilidad exportada del ERP (APPLYSYS): plan de cuentas numérico (1 activo, 2 pasivo,
 * 3 patrimonio, 4 ingresos, 5 egresos, 6 resultados por inflación) y estado de resultados
 * contable (lo devengado) por mes.
 */

export type TipoCuentaErp = 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'egreso';

export function tipoCuentaErp(codigo: string): TipoCuentaErp {
  return ({ '1': 'activo', '2': 'pasivo', '3': 'patrimonio', '4': 'ingreso' } as const)[codigo.trim()[0] as '1'] ?? 'egreso';
}

/** Agrupación por defecto de las cuentas de resultado en el EERR (se puede cambiar cuenta por cuenta). */
export function categoriaPorDefecto(codigo: string, descripcion: string): string | null {
  const c = codigo.trim();
  if (tipoCuentaErp(c) !== 'ingreso' && tipoCuentaErp(c) !== 'egreso') return null;
  const d = descripcion.toLowerCase();
  if (c.startsWith('411')) return 'Ingresos';
  if (c.startsWith('42') || c.startsWith('522') && !/director/.test(d) || c.startsWith('6')) return 'Resultados financieros';
  if (/director/.test(d) && c.startsWith('522')) return 'RRHH';
  if (c.startsWith('511') || c.startsWith('512') || c.startsWith('513')) return 'RRHH';
  if (c.startsWith('514')) return 'Honorarios';
  if (c.startsWith('515')) return 'Viáticos y representación';
  if (c.startsWith('5182') && /publicidad|mkt|comercial|expos/.test(d)) return 'Comercial y marketing';
  if (/seguro/.test(d)) return 'Seguros';
  if (c.startsWith('516') || c.startsWith('517') || c.startsWith('518')) return /iibb|impuesto/.test(d) ? 'Impuestos' : 'Oficinas';
  if (c === '5230') return 'Otros egresos';
  if (c.startsWith('523')) return 'Sistemas y tecnología';
  if (c.startsWith('524')) return /certificac/.test(d) ? 'Honorarios' : /ganancias/.test(d) ? 'Impuesto a las ganancias' : 'Impuestos';
  if (c.startsWith('525')) return 'Bancos';
  if (c.startsWith('526')) return 'Amortizaciones';
  return 'Otros egresos';
}

export const ORDEN_CATEGORIAS_ERP = ['Ingresos', 'RRHH', 'Honorarios', 'Oficinas', 'Sistemas y tecnología', 'Viáticos y representación', 'Comercial y marketing', 'Seguros', 'Impuestos', 'Bancos', 'Amortizaciones', 'Otros egresos', 'Resultados financieros', 'Impuesto a las ganancias'];

/** Asientos que no son resultado del período (apertura, cierre, refundición de cuentas). */
export const esAsientoDeCierre = (concepto: string | null | undefined) => /apertura|cierre|refundici/i.test(concepto ?? '');

export interface LineaErp { fecha: string; cuentaCodigo: string; debe: Decimal.Value; haber: Decimal.Value; concepto?: string | null }

/** Importe con signo del EERR: ingresos positivos, egresos negativos (haber − debe). */
export function importeResultado(l: LineaErp): Decimal {
  return new Decimal(l.haber).minus(l.debe);
}

/** Controla que el archivo cuadre: total del debe igual al del haber. */
export function cuadra(lineas: LineaErp[]): { debe: Decimal; haber: Decimal; diferencia: Decimal } {
  const debe = lineas.reduce((a, l) => a.plus(l.debe), new Decimal(0));
  const haber = lineas.reduce((a, l) => a.plus(l.haber), new Decimal(0));
  return { debe, haber, diferencia: debe.minus(haber) };
}
