/** Tipos y lectura de extractos para caja y bancos. */
export interface Rubro { id: string; categoria: string; subcategoria: string; orden: number; excluirDelResultado: boolean; activo: boolean }
export interface CuentaTesoreria { id: string; nombre: string; tipo: string; moneda: string; cuentaContableId: string | null; saldoInicial: string; fechaSaldoInicial: string | null; activo: boolean; saldo: string; ultimoMovimiento: string | null; movimientos: number }
export interface Movimiento { id: string; cuentaTesoreriaId: string; fecha: string; concepto: string; detalle: string | null; importe: string; rubroId: string | null; clasificadoPor: string | null; nota: string | null; sugerencia: { rubroId: string; confianza: number; motivo: string } | null }
export const nombreRubro = (r?: Rubro) => (r ? `${r.categoria} › ${r.subcategoria}` : '');

export interface FilaExtracto { cuenta: string; fecha: string; concepto: string | null; detalle: string | null; importe: number; categoria: string | null; subcategoria: string | null; nota: string | null }

const normal = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const COL: Record<string, keyof FilaExtracto | 'credito' | 'debito'> = { banco: 'cuenta', cuenta: 'cuenta', fecha: 'fecha', concepto: 'concepto', descripcion: 'concepto', detalle: 'detalle', importe: 'importe', monto: 'importe', credito: 'credito', debito: 'debito', categoria: 'categoria', subcategoria: 'subcategoria', detalleadic: 'nota', nota: 'nota' };

const aFecha = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const aNumero = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const texto = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s || null;
};

/**
 * Lee una hoja de movimientos (como la hoja "Movimientos" del Excel de EERR o un extracto bancario):
 * Banco/Cuenta, Fecha, Concepto, Crédito y Débito (o Importe), Detalle y, si hay, Categoría y Subcategoría.
 * cuentaPorDefecto se usa si la hoja no trae la columna de banco.
 */
export function leerExtracto(filas: unknown[][], cuentaPorDefecto = ''): FilaExtracto[] {
  const h = filas.findIndex((f) => {
    const ks = f.map((c) => COL[normal(c)]);
    return ks.includes('fecha') && (ks.includes('importe') || ks.includes('credito') || ks.includes('debito'));
  });
  if (h < 0) return [];
  const idx: Record<string, number> = {};
  filas[h].forEach((c, i) => {
    const k = COL[normal(c)];
    if (k && idx[k] === undefined) idx[k] = i;
  });
  const g = (f: unknown[], k: string) => (idx[k] === undefined ? null : f[idx[k]]);
  const out: FilaExtracto[] = [];
  for (const f of filas.slice(h + 1)) {
    const fecha = aFecha(g(f, 'fecha'));
    const importe = idx.importe !== undefined ? aNumero(g(f, 'importe')) : aNumero(g(f, 'credito')) + aNumero(g(f, 'debito')) * (aNumero(g(f, 'debito')) > 0 ? -1 : 1);
    const cuenta = texto(g(f, 'cuenta')) ?? cuentaPorDefecto;
    if (!fecha || !importe || !cuenta) continue;
    out.push({ cuenta, fecha, concepto: texto(g(f, 'concepto')), detalle: texto(g(f, 'detalle')), importe, categoria: texto(g(f, 'categoria')), subcategoria: texto(g(f, 'subcategoria')), nota: texto(g(f, 'nota')) });
  }
  return out;
}
