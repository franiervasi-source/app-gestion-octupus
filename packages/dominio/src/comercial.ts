import Decimal from 'decimal.js';
import { precioConMargen } from './costo-hora';

/**
 * Comercial: costo de los perfiles (matriz salarial), precio de una propuesta con margen
 * objetivo, EERR del deal y forecast ponderado. Sigue el Excel "Opportunity Sale"
 * (hojas PNL ARG, Costeo Preventa y HH Eng).
 */

export type Etapa = 'prospecto' | 'calificada' | 'propuesta' | 'negociacion' | 'ganada' | 'perdida';
export const ETAPAS: Etapa[] = ['prospecto', 'calificada', 'propuesta', 'negociacion', 'ganada', 'perdida'];
export const NOMBRE_ETAPA: Record<Etapa, string> = { prospecto: 'Prospecto', calificada: 'Calificada', propuesta: 'Propuesta enviada', negociacion: 'Negociación', ganada: 'Ganada', perdida: 'Perdida' };
/** Probabilidad de cierre por defecto según la etapa (se puede pisar en cada oportunidad). */
export const PROBABILIDAD_ETAPA: Record<Etapa, number> = { prospecto: 0.1, calificada: 0.25, propuesta: 0.5, negociacion: 0.75, ganada: 1, perdida: 0 };

/** Margen bruto objetivo por tipo de línea (Costeo Preventa: servicios 55 %, DevOps 70 %, annuity 35 %). */
export type TipoLinea = 'servicios' | 'suscripcion' | 'managed' | 'producto';
export const MARGEN_POR_TIPO: Record<TipoLinea, number> = { servicios: 0.55, suscripcion: 0.55, managed: 0.35, producto: 0.3 };
/** Comisión de venta sobre la contribución marginal (PNL ARG). */
export const COMISION_VENTA = 0.04;

export interface Perfil {
  salario: Decimal.Value;
  porcentajeCostoCompania: Decimal.Value;
  adicionalRRHH: Decimal.Value;
  horasMes: Decimal.Value;
}

/** Costo mensual de un perfil: salario + cargas de la compañía + adicional de RR.HH. */
export function costoMensualPerfil(p: Perfil): Decimal {
  return new Decimal(p.salario).times(new Decimal(1).plus(p.porcentajeCostoCompania)).plus(p.adicionalRRHH);
}

/**
 * Costo hora de un perfil en la moneda de la propuesta. tc = unidades de moneda local por
 * unidad de la moneda de la propuesta (ej. 1.520 pesos por dólar); 1 si es la misma moneda.
 */
export function costoHoraPerfil(p: Perfil, tc: Decimal.Value = 1): Decimal {
  return costoMensualPerfil(p).div(p.horasMes).div(tc);
}

export interface LineaPropuesta {
  tipo: TipoLinea;
  descripcion: string;
  cantidad: Decimal.Value;
  horas?: Decimal.Value | null;
  /** Costo hora del perfil (servicios) o costo unitario (resto), en la moneda de la propuesta. */
  costoUnitario: Decimal.Value | null;
  /** Si viene, se usa este precio; si no, sale del margen. */
  precioUnitario?: Decimal.Value | null;
}

export interface LineaCalculada {
  costo: Decimal;
  precio: Decimal;
  margen: Decimal;
  margenPorcentaje: Decimal | null;
}

/** Costo y precio de una línea: para servicios, cantidad de personas × horas × costo hora. */
export function calcularLinea(l: LineaPropuesta, margenObjetivo?: Decimal.Value): LineaCalculada {
  const unidades = new Decimal(l.cantidad).times(l.tipo === 'servicios' || l.tipo === 'managed' ? (l.horas ?? 1) : 1);
  const costo = unidades.times(l.costoUnitario ?? 0).toDecimalPlaces(2);
  const margen = margenObjetivo !== undefined && l.tipo === 'servicios' ? margenObjetivo : MARGEN_POR_TIPO[l.tipo];
  const precio = (l.precioUnitario !== null && l.precioUnitario !== undefined ? unidades.times(l.precioUnitario) : precioConMargen(costo, margen)).toDecimalPlaces(2);
  return { costo, precio, margen: precio.minus(costo), margenPorcentaje: precio.isZero() ? null : precio.minus(costo).div(precio) };
}

export interface EerrDeal {
  ventas: Decimal;
  ventasPorTipo: Record<TipoLinea, Decimal>;
  costoDirecto: Decimal;
  costoPorTipo: Record<TipoLinea, Decimal>;
  impuestos: Decimal;
  costoTotal: Decimal;
  contribucionMarginal: Decimal;
  margenPorcentaje: Decimal | null;
  comisionVenta: Decimal;
  resultado: Decimal;
}

/**
 * EERR del deal (hoja PNL ARG): ventas, costos directos, impuestos locales sobre ventas,
 * contribución marginal, % y comisión de venta (4 % de la contribución).
 */
export function eerrDelDeal(lineas: LineaPropuesta[], opciones: { margenObjetivo?: Decimal.Value; tasaImpuestos?: Decimal.Value } = {}): EerrDeal & { lineas: LineaCalculada[] } {
  const cero = () => ({ servicios: new Decimal(0), suscripcion: new Decimal(0), managed: new Decimal(0), producto: new Decimal(0) });
  const ventasPorTipo = cero();
  const costoPorTipo = cero();
  const calculadas = lineas.map((l) => {
    const c = calcularLinea(l, opciones.margenObjetivo);
    ventasPorTipo[l.tipo] = ventasPorTipo[l.tipo].plus(c.precio);
    costoPorTipo[l.tipo] = costoPorTipo[l.tipo].plus(c.costo);
    return c;
  });
  const ventas = Object.values(ventasPorTipo).reduce((a, b) => a.plus(b), new Decimal(0));
  const costoDirecto = Object.values(costoPorTipo).reduce((a, b) => a.plus(b), new Decimal(0));
  const impuestos = ventas.times(opciones.tasaImpuestos ?? 0).toDecimalPlaces(2);
  const costoTotal = costoDirecto.plus(impuestos);
  const contribucionMarginal = ventas.minus(costoTotal);
  const comisionVenta = Decimal.max(0, contribucionMarginal.times(COMISION_VENTA)).toDecimalPlaces(2);
  return {
    lineas: calculadas,
    ventas,
    ventasPorTipo,
    costoDirecto,
    costoPorTipo,
    impuestos,
    costoTotal,
    contribucionMarginal,
    margenPorcentaje: ventas.isZero() ? null : contribucionMarginal.div(ventas),
    comisionVenta,
    resultado: contribucionMarginal.minus(comisionVenta),
  };
}

export interface OportunidadForecast {
  etapa: Etapa;
  probabilidad: Decimal.Value | null;
  montoMensual: Decimal.Value | null;
  meses: number | null;
  montoUnico: Decimal.Value | null;
  inicioEstimado: string | null; // AAAA-MM-DD
  fechaCierre: string | null;
}

export const probabilidadDe = (o: Pick<OportunidadForecast, 'etapa' | 'probabilidad'>) => (o.probabilidad === null || o.probabilidad === undefined ? new Decimal(PROBABILIDAD_ETAPA[o.etapa]) : new Decimal(o.probabilidad));

/** Valor total del contrato: monto mensual × meses + monto único. */
export function valorTotal(o: Pick<OportunidadForecast, 'montoMensual' | 'meses' | 'montoUnico'>): Decimal {
  return new Decimal(o.montoMensual ?? 0).times(o.meses ?? 1).plus(o.montoUnico ?? 0);
}

const sumarMeses = (periodo: string, n: number) => {
  const d = new Date(`${periodo.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/**
 * Forecast por mes (AAAA-MM): cada oportunidad abierta reparte su monto mensual desde el inicio
 * estimado (o el mes siguiente al cierre) durante sus meses; el monto único cae en el primer mes.
 * Devuelve el total y el ponderado por probabilidad. Las perdidas no suman.
 */
export function forecastMensual(ops: OportunidadForecast[]): Map<string, { total: Decimal; ponderado: Decimal }> {
  const m = new Map<string, { total: Decimal; ponderado: Decimal }>();
  const sumar = (mes: string, v: Decimal, p: Decimal) => {
    const x = m.get(mes) ?? { total: new Decimal(0), ponderado: new Decimal(0) };
    m.set(mes, { total: x.total.plus(v), ponderado: x.ponderado.plus(v.times(p)) });
  };
  for (const o of ops) {
    if (o.etapa === 'perdida') continue;
    const inicio = o.inicioEstimado ?? (o.fechaCierre ? sumarMeses(o.fechaCierre, 1) : null);
    if (!inicio) continue;
    const p = probabilidadDe(o);
    const meses = Math.max(1, o.meses ?? 1);
    if (o.montoMensual) for (let i = 0; i < meses; i++) sumar(sumarMeses(inicio, i), new Decimal(o.montoMensual), p);
    if (o.montoUnico) sumar(inicio.slice(0, 7), new Decimal(o.montoUnico), p);
  }
  return new Map([...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
}

/** Validación de un cambio de etapa: perder exige motivo. */
export function validarEtapa(etapa: Etapa, motivoPerdida?: string | null): string | null {
  if (!ETAPAS.includes(etapa)) return 'Etapa desconocida';
  if (etapa === 'perdida' && !motivoPerdida?.trim()) return 'Para marcarla perdida hay que indicar el motivo';
  return null;
}
