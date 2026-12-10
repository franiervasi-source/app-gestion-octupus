import Decimal from 'decimal.js';

/**
 * Caja y gestión: los movimientos de bancos y cajas se clasifican en rubros
 * (categoría > subcategoría) y con eso se arma el EERR de gestión por mes,
 * igual que la hoja "Resultado" del Excel de EERR.
 */

/** Concepto bancario sin números ni fechas, para reconocer movimientos del mismo tipo. */
export function claveConcepto(concepto: string): string {
  return concepto
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\d+([./-]\d+)*/g, ' ')
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface MovimientoClasificado {
  concepto: string;
  detalle?: string | null;
  importe: Decimal.Value;
  rubroId: string | null;
}

export interface ReglaRubro {
  patron: string;
  signo: 'ingreso' | 'egreso' | 'ambos';
  rubroId: string;
}

const signoDe = (importe: Decimal.Value) => (new Decimal(importe).gte(0) ? 'ingreso' : 'egreso');
const contiene = (texto: string, patron: string) => claveConcepto(texto).includes(claveConcepto(patron));

/**
 * Propone el rubro de un movimiento: primero las reglas explícitas; si no, lo que se usó
 * en el pasado para movimientos con el mismo concepto, detalle y signo. Devuelve la confianza (0 a 1).
 */
export function sugerirRubro(mov: { concepto: string; detalle?: string | null; importe: Decimal.Value }, reglas: ReglaRubro[], historia: MovimientoClasificado[]): { rubroId: string; confianza: number; motivo: 'regla' | 'historia' } | null {
  const signo = signoDe(mov.importe);
  const texto = `${mov.concepto} ${mov.detalle ?? ''}`;
  const regla = reglas.find((r) => (r.signo === 'ambos' || r.signo === signo) && contiene(texto, r.patron));
  if (regla) return { rubroId: regla.rubroId, confianza: 1, motivo: 'regla' };

  const clave = claveConcepto(mov.concepto);
  const claveDet = claveConcepto(mov.detalle ?? '').slice(0, 24);
  const parecidos = historia.filter((h) => h.rubroId && signoDe(h.importe) === signo && claveConcepto(h.concepto) === clave);
  // Si el detalle distingue (ej. transferencias de distintos clientes), se prefiere el que coincide también en detalle.
  const conDetalle = claveDet ? parecidos.filter((h) => claveConcepto(h.detalle ?? '').slice(0, 24) === claveDet) : [];
  const base = conDetalle.length ? conDetalle : parecidos;
  if (!base.length) return null;
  const votos = new Map<string, number>();
  for (const h of base) votos.set(h.rubroId!, (votos.get(h.rubroId!) ?? 0) + 1);
  const [rubroId, n] = [...votos.entries()].sort((a, b) => b[1] - a[1])[0];
  return { rubroId, confianza: (n / base.length) * Math.min(1, base.length / 3), motivo: 'historia' };
}

/** Confianza mínima para clasificar sola un movimiento importado. */
export const CONFIANZA_AUTOMATICA = 0.9;

export interface Rubro {
  id: string;
  categoria: string;
  subcategoria: string;
  orden: number;
  excluirDelResultado: boolean;
}

export interface FilaEerr {
  categoria: string;
  subcategoria: string | null; // null = total de la categoría
  meses: number[]; // 12 valores
  total: number;
}

/**
 * EERR de gestión de un año: suma por rubro y mes. Ingresos positivos, egresos negativos.
 * tc(mes) convierte a otra moneda (ej. dólares al BNA promedio del mes); sin tc queda en pesos.
 */
export function eerrDeGestion(movs: { fecha: string; importe: Decimal.Value; rubroId: string | null }[], rubros: Rubro[], anio: number, tc?: (mes: number) => Decimal.Value | null) {
  const porRubro = new Map<string, Decimal[]>();
  const sinClasificar = Array.from({ length: 12 }, () => new Decimal(0));
  for (const m of movs) {
    if (Number(m.fecha.slice(0, 4)) !== anio) continue;
    const mes = Number(m.fecha.slice(5, 7)) - 1;
    let v = new Decimal(m.importe);
    if (tc) {
      const t = tc(mes + 1);
      if (!t || new Decimal(t).lte(0)) continue;
      v = v.div(t);
    }
    if (!m.rubroId) {
      sinClasificar[mes] = sinClasificar[mes].plus(v);
      continue;
    }
    const arr = porRubro.get(m.rubroId) ?? Array.from({ length: 12 }, () => new Decimal(0));
    arr[mes] = arr[mes].plus(v);
    porRubro.set(m.rubroId, arr);
  }
  const ordenados = [...rubros].sort((a, b) => a.orden - b.orden || a.categoria.localeCompare(b.categoria) || a.subcategoria.localeCompare(b.subcategoria));
  const categorias = [...new Set(ordenados.map((r) => r.categoria))];
  const r2 = (d: Decimal) => d.toDecimalPlaces(2).toNumber();
  const filas: (FilaEerr & { excluida: boolean })[] = [];
  const resultado = Array.from({ length: 12 }, () => new Decimal(0));
  const ingresos = Array.from({ length: 12 }, () => new Decimal(0));
  for (const cat of categorias) {
    const rs = ordenados.filter((r) => r.categoria === cat && porRubro.has(r.id));
    if (!rs.length) continue;
    const tot = Array.from({ length: 12 }, () => new Decimal(0));
    for (const r of rs) {
      const v = porRubro.get(r.id)!;
      v.forEach((x, i) => (tot[i] = tot[i].plus(x)));
      filas.push({ categoria: cat, subcategoria: r.subcategoria, meses: v.map(r2), total: r2(v.reduce((a, b) => a.plus(b), new Decimal(0))), excluida: r.excluirDelResultado });
      if (!r.excluirDelResultado) v.forEach((x, i) => (resultado[i] = resultado[i].plus(x)));
      if (!r.excluirDelResultado && cat === 'Ingresos') v.forEach((x, i) => (ingresos[i] = ingresos[i].plus(x)));
    }
    filas.push({ categoria: cat, subcategoria: null, meses: tot.map(r2), total: r2(tot.reduce((a, b) => a.plus(b), new Decimal(0))), excluida: rs.every((r) => r.excluirDelResultado) });
  }
  const suma = (v: Decimal[]) => r2(v.reduce((a, b) => a.plus(b), new Decimal(0)));
  return {
    filas,
    ingresos: { meses: ingresos.map(r2), total: suma(ingresos) },
    resultado: { meses: resultado.map(r2), total: suma(resultado) },
    sinClasificar: { meses: sinClasificar.map(r2), total: suma(sinClasificar) },
  };
}
