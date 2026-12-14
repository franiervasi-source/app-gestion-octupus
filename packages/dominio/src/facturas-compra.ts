import Decimal from 'decimal.js';

/**
 * Facturas de compra con varias líneas, como en APPLYSYS: cada línea va a una cuenta contable con su
 * alícuota de IVA. Se puede cargar el importe (y sale el IVA) o el IVA (y sale el importe).
 */

/** Tratamiento de IVA de una línea. */
export type TipoIva = 'gravado' | 'exento' | 'no_gravado';

/** Alícuotas de IVA vigentes en Argentina para una línea gravada (en %). */
export const ALICUOTAS_GRAVADAS = [21, 10.5, 27, 5, 2.5, 0] as const;

export interface LineaCompra {
  cuentaId: string;
  tipoIva: TipoIva;
  alicuota: number; // 0 si no es gravada
  importe: Decimal.Value; // neto (gravado, exento o no gravado)
  iva: Decimal.Value;
  departamento?: string | null;
  comentario?: string | null;
}

export interface PercepcionCompra {
  tipo: 'iva' | 'iibb';
  jurisdiccion?: string | null; // provincia para IIBB
  importe: Decimal.Value;
}

/** IVA de un importe neto a una alícuota (redondeado a centavos). */
export const ivaDeImporte = (importe: Decimal.Value, alicuota: number) => new Decimal(importe).mul(alicuota).div(100).toDecimalPlaces(2);

/** Importe neto que corresponde a un IVA a una alícuota (lo que hace APPLYSYS al cargar el IVA primero). */
export const importeDeIva = (iva: Decimal.Value, alicuota: number) => (alicuota > 0 ? new Decimal(iva).mul(100).div(alicuota).toDecimalPlaces(2) : new Decimal(0));

/** Diferencia máxima aceptada entre el IVA cargado y el calculado (el proveedor puede redondear distinto). */
export const TOLERANCIA_IVA = 1;

/** Revisa una línea: importes positivos, IVA solo en las gravadas y coherente con la alícuota. Devuelve el error o null. */
export function errorDeLinea(l: LineaCompra): string | null {
  const importe = new Decimal(l.importe);
  const iva = new Decimal(l.iva);
  if (importe.lte(0)) return 'Cada línea tiene que tener un importe mayor a cero';
  if (iva.lt(0)) return 'El IVA no puede ser negativo';
  if (l.tipoIva !== 'gravado') return iva.isZero() ? null : 'Una línea exenta o no gravada no lleva IVA';
  if (!(ALICUOTAS_GRAVADAS as readonly number[]).includes(l.alicuota)) return `Alícuota de IVA inválida: ${l.alicuota} %`;
  const esperado = ivaDeImporte(importe, l.alicuota);
  if (iva.minus(esperado).abs().gt(TOLERANCIA_IVA)) return `El IVA de ${importe.toFixed(2)} al ${l.alicuota} % debería ser ${esperado.toFixed(2)} y se cargó ${iva.toFixed(2)}`;
  return null;
}

/** Totales de la factura a partir de sus líneas y percepciones. */
export function totalesFactura(lineas: LineaCompra[], percepciones: PercepcionCompra[] = []) {
  const suma = (xs: Decimal.Value[]) => xs.reduce<Decimal>((a, x) => a.plus(x), new Decimal(0));
  const neto = suma(lineas.filter((l) => l.tipoIva === 'gravado').map((l) => l.importe));
  const noGravado = suma(lineas.filter((l) => l.tipoIva !== 'gravado').map((l) => l.importe));
  const iva = suma(lineas.map((l) => l.iva));
  const percepcionIva = suma(percepciones.filter((p) => p.tipo === 'iva').map((p) => p.importe));
  const percepcionIibb = suma(percepciones.filter((p) => p.tipo === 'iibb').map((p) => p.importe));
  const total = neto.plus(noGravado).plus(iva).plus(percepcionIva).plus(percepcionIibb);
  // IVA por alícuota: lo pide el libro IVA compras digital
  const porAlicuota = new Map<number, { neto: Decimal; iva: Decimal }>();
  for (const l of lineas.filter((x) => x.tipoIva === 'gravado')) {
    const a = porAlicuota.get(l.alicuota) ?? { neto: new Decimal(0), iva: new Decimal(0) };
    porAlicuota.set(l.alicuota, { neto: a.neto.plus(l.importe), iva: a.iva.plus(l.iva) });
  }
  return { neto, noGravado, iva, percepcionIva, percepcionIibb, total, porAlicuota };
}

/**
 * Reparte el gasto de la factura (en moneda local) entre las cuentas de sus líneas, proporcional al
 * importe de cada una; la diferencia de redondeo va a la línea más grande para que el asiento cierre.
 */
export function gastoPorCuenta(lineas: { cuentaId: string; importe: Decimal.Value }[], gastoLocal: Decimal.Value): { cuentaId: string; importe: Decimal }[] {
  const total = lineas.reduce((a, l) => a.plus(l.importe), new Decimal(0));
  const objetivo = new Decimal(gastoLocal);
  if (total.isZero()) return [];
  const porCuenta = new Map<string, Decimal>();
  for (const l of lineas) porCuenta.set(l.cuentaId, (porCuenta.get(l.cuentaId) ?? new Decimal(0)).plus(l.importe));
  const r = [...porCuenta].map(([cuentaId, imp]) => ({ cuentaId, importe: imp.div(total).mul(objetivo).toDecimalPlaces(2) }));
  const dif = objetivo.minus(r.reduce((a, x) => a.plus(x.importe), new Decimal(0)));
  if (!dif.isZero()) {
    const mayor = r.reduce((max, x) => (x.importe.gt(max.importe) ? x : max));
    mayor.importe = mayor.importe.plus(dif);
  }
  return r;
}

/** Jurisdicciones de IIBB (códigos del Convenio Multilateral), para las percepciones por provincia. */
export const JURISDICCIONES_IIBB = [
  ['901', 'Ciudad Autónoma de Buenos Aires'], ['902', 'Buenos Aires'], ['903', 'Catamarca'], ['904', 'Córdoba'], ['905', 'Corrientes'], ['906', 'Chaco'],
  ['907', 'Chubut'], ['908', 'Entre Ríos'], ['909', 'Formosa'], ['910', 'Jujuy'], ['911', 'La Pampa'], ['912', 'La Rioja'], ['913', 'Mendoza'],
  ['914', 'Misiones'], ['915', 'Neuquén'], ['916', 'Río Negro'], ['917', 'Salta'], ['918', 'San Juan'], ['919', 'San Luis'], ['920', 'Santa Cruz'],
  ['921', 'Santa Fe'], ['922', 'Santiago del Estero'], ['923', 'Tierra del Fuego'], ['924', 'Tucumán'],
] as const;
