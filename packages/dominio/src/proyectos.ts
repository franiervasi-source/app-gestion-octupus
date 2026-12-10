import Decimal from 'decimal.js';

/**
 * Proyectos y horas: cobertura del contrato (horas entregadas vs. contratadas),
 * ocupación de cada persona (entregadas vs. capacidad) y margen real
 * (ingresos del proyecto menos horas × costo hora de quien las hizo).
 */

const tokens = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length > 1);

/**
 * Encuentra el legajo de un recurso escrito como "Nombre Apellido" (planillas de horas)
 * entre legajos escritos como "APELLIDO NOMBRE" (recibos). Todas las palabras del recurso
 * tienen que estar en el legajo y el resultado tiene que ser único.
 */
export function emparejarPersona<T extends { id: string; nombre: string }>(recurso: string, empleados: T[]): T | null {
  const r = tokens(recurso);
  if (!r.length) return null;
  const candidatos = empleados.filter((e) => {
    const t = new Set(tokens(e.nombre));
    return r.every((x) => t.has(x));
  });
  return candidatos.length === 1 ? candidatos[0] : null;
}

export interface Cobertura {
  contratadas: number;
  entregadas: number;
  ratio: number | null;
  gap: number;
  estado: 'sin_contrato' | 'debajo' | 'en_linea' | 'excedido';
}

/** Cobertura del contrato en un mes. En línea = entre 90 % y 110 % de lo contratado. */
export function cobertura(contratadas: Decimal.Value | null, entregadas: Decimal.Value): Cobertura {
  const c = new Decimal(contratadas ?? 0);
  const e = new Decimal(entregadas);
  if (c.lte(0)) return { contratadas: 0, entregadas: e.toNumber(), ratio: null, gap: e.toNumber(), estado: 'sin_contrato' };
  const ratio = e.div(c);
  return { contratadas: c.toNumber(), entregadas: e.toNumber(), ratio: ratio.toDecimalPlaces(4).toNumber(), gap: e.minus(c).toNumber(), estado: ratio.lt(0.9) ? 'debajo' : ratio.gt(1.1) ? 'excedido' : 'en_linea' };
}

/** Ocupación de una persona en un mes: horas entregadas a clientes sobre su capacidad. */
export function ocupacion(capacidadHoras: Decimal.Value, horas: { tipo: string; horas: Decimal.Value }[]) {
  const cap = new Decimal(capacidadHoras);
  const total = horas.reduce((a, h) => a.plus(h.horas), new Decimal(0));
  const cliente = horas.filter((h) => h.tipo === 'cliente').reduce((a, h) => a.plus(h.horas), new Decimal(0));
  return {
    capacidad: cap.toNumber(),
    entregadas: total.toNumber(),
    aClientes: cliente.toNumber(),
    ocupacion: cap.gt(0) ? total.div(cap).toDecimalPlaces(4).toNumber() : null,
    facturable: cap.gt(0) ? cliente.div(cap).toDecimalPlaces(4).toNumber() : null,
    sobrecargada: cap.gt(0) && total.gt(cap.times(1.1)),
  };
}

/** Margen real de un proyecto: ingresos menos el costo de las horas que se le dedicaron. */
export function margenProyecto(ingresos: Decimal.Value, horas: { horas: Decimal.Value; costoHora: Decimal.Value | null }[]) {
  const sinCosto = horas.filter((h) => h.costoHora === null).reduce((a, h) => a.plus(h.horas), new Decimal(0));
  const costo = horas.filter((h) => h.costoHora !== null).reduce((a, h) => a.plus(new Decimal(h.horas).times(h.costoHora!)), new Decimal(0)).toDecimalPlaces(2);
  const ing = new Decimal(ingresos);
  const margen = ing.minus(costo);
  return { ingresos: ing.toNumber(), costo: costo.toNumber(), margen: margen.toNumber(), margenPorcentaje: ing.gt(0) ? margen.div(ing).toDecimalPlaces(4).toNumber() : null, horasSinCosto: sinCosto.toNumber() };
}
