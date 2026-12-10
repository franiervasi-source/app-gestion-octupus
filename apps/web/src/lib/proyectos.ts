/** Lectura del Excel de reporte de proyectos (hojas Hs entregadas, Hs Contratadas y Capacity). */
export interface FilaReporte { periodo: string; recurso?: string | null; proyecto?: string | null; cliente?: string | null; pais?: string | null; unidad?: string | null; tipo?: string | null; detalle?: string | null; horas: number }

const normal = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(a\)/g, '').replace(/[^a-z+]/g, '');
const aMes = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 7);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 7);
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : null;
};
const COL: Record<string, keyof FilaReporte> = { periodo: 'periodo', recurso: 'recurso', capacity: 'recurso', codproyecto: 'proyecto', cliente: 'cliente', pais: 'pais', unidaddenegocio: 'unidad', unidad: 'unidad', tipo: 'tipo', detalle: 'detalle', horas: 'horas', contrato: 'horas' };

/** Lee una hoja con encabezados en la primera fila. */
export function leerHoja(filas: unknown[][]): FilaReporte[] {
  const [enc, ...resto] = filas;
  if (!enc) return [];
  const idx: Partial<Record<keyof FilaReporte, number>> = {};
  enc.forEach((c, i) => {
    const k = COL[normal(c)];
    if (k && idx[k] === undefined) idx[k] = i;
  });
  if (idx.periodo === undefined || idx.horas === undefined) return [];
  const out: FilaReporte[] = [];
  for (const f of resto) {
    const periodo = aMes(f[idx.periodo]);
    const horas = Number(f[idx.horas!]);
    if (!periodo || !Number.isFinite(horas) || horas <= 0) continue;
    const g = (k: keyof FilaReporte) => (idx[k] === undefined ? null : String(f[idx[k]!] ?? '').trim() || null);
    out.push({ periodo, recurso: g('recurso'), proyecto: g('proyecto'), cliente: g('cliente'), pais: g('pais'), unidad: g('unidad'), tipo: g('tipo'), detalle: g('detalle'), horas });
  }
  return out;
}
