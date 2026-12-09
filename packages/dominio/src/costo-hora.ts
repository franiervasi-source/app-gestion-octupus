import Decimal from 'decimal.js';

/**
 * Parámetros del costo hora teórico. Todos se configuran desde la app
 * (módulo maestros → parámetros de costo) y se versionan por fecha.
 *
 * Fórmula (pedido original, ver docs/reglas-de-negocio.md):
 *   sueldo proyectado = sueldo bruto × (1 + inflación mensual) ^ meses de proyección
 *   costo mensual     = sueldo proyectado × (1 + % costos RR.HH.) + adicional fijo RR.HH.
 *   horas útiles      = días hábiles × horas por día × (1 − días de vacaciones / días hábiles al año) × ocupación
 *   costo hora        = costo mensual ÷ horas útiles
 *
 * PENDIENTE DE CONFIRMAR (pregunta 11): el Excel HH Eng usa 176 × 0,9 ÷ 1,0435 = 151,8 h
 * y un adicional fijo de $100.000. Con los valores por defecto de abajo da ≈ 149,4 h
 * (176 × (1 − 15 ÷ 264) × 0,9), no los 152 h del pedido: hay que confirmar la fórmula.
 */
export interface ParametrosCostoHora {
  inflacionMensual: Decimal.Value; // ej. 0.02 = 2 % mensual
  mesesProyeccion: number; // ej. 6
  porcentajeCostosRRHH: Decimal.Value; // ej. 0.5 = 50 %
  adicionalFijoRRHH: Decimal.Value; // monto fijo por mes, misma moneda que el sueldo
  diasHabilesMes: number; // ej. 22
  horasPorDia: number; // ej. 8
  diasVacacionesAnio: number; // ej. 15
  ocupacion: Decimal.Value; // ej. 0.9
}

export const PARAMETROS_POR_DEFECTO: ParametrosCostoHora = {
  inflacionMensual: 0,
  mesesProyeccion: 6,
  porcentajeCostosRRHH: 0.5,
  adicionalFijoRRHH: 0,
  diasHabilesMes: 22,
  horasPorDia: 8,
  diasVacacionesAnio: 15,
  ocupacion: 0.9,
};

export function horasUtilesMensuales(p: ParametrosCostoHora): Decimal {
  const horasBrutas = new Decimal(p.diasHabilesMes).times(p.horasPorDia);
  const diasHabilesAnio = new Decimal(p.diasHabilesMes).times(12);
  const factorVacaciones = new Decimal(1).minus(new Decimal(p.diasVacacionesAnio).div(diasHabilesAnio));
  return horasBrutas.times(factorVacaciones).times(p.ocupacion);
}

export function sueldoProyectado(sueldoBruto: Decimal.Value, p: ParametrosCostoHora): Decimal {
  return new Decimal(sueldoBruto).times(new Decimal(1).plus(p.inflacionMensual).pow(p.mesesProyeccion));
}

export function costoMensualEmpresa(sueldoBruto: Decimal.Value, p: ParametrosCostoHora): Decimal {
  return sueldoProyectado(sueldoBruto, p).times(new Decimal(1).plus(p.porcentajeCostosRRHH)).plus(p.adicionalFijoRRHH);
}

export function costoHoraTeorico(sueldoBruto: Decimal.Value, p: ParametrosCostoHora): Decimal {
  const horas = horasUtilesMensuales(p);
  if (horas.lte(0)) throw new Error('Las horas útiles deben ser mayores a cero');
  return costoMensualEmpresa(sueldoBruto, p).div(horas);
}

/** Precio de venta a partir de un costo y un margen bruto sobre el precio (GM). precio = costo ÷ (1 − margen) */
export function precioConMargen(costo: Decimal.Value, margenBruto: Decimal.Value): Decimal {
  const m = new Decimal(margenBruto);
  if (m.gte(1)) throw new Error('El margen debe ser menor a 100 %');
  return new Decimal(costo).div(new Decimal(1).minus(m));
}
