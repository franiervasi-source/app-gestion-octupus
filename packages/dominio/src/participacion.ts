import Decimal from 'decimal.js';

export interface Participacion {
  duena: string; // id de la sociedad o accionista que posee
  poseida: string; // id de la sociedad poseída
  porcentaje: Decimal.Value; // 0..1
}

/**
 * Participación efectiva de `desde` en `hasta` siguiendo la cascada societaria
 * (suma de productos por todos los caminos). Detecta ciclos.
 */
export function participacionEfectiva(participaciones: Participacion[], desde: string, hasta: string, visitados: Set<string> = new Set()): Decimal {
  if (desde === hasta) return new Decimal(1);
  if (visitados.has(desde)) throw new Error('Ciclo en la cascada societaria');
  const v = new Set(visitados).add(desde);
  let total = new Decimal(0);
  for (const p of participaciones.filter((x) => x.duena === desde)) {
    total = total.plus(new Decimal(p.porcentaje).times(participacionEfectiva(participaciones, p.poseida, hasta, v)));
  }
  return total;
}
