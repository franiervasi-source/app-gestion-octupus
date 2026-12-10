/** Tipos de RRHH y lectura del Excel de payroll. */
export interface Empleado { id: string; nombre: string; cuil: string | null; fechaIngreso: string; fechaEgreso: string | null; puesto: string | null; area: string | null; modalidad: 'dependencia' | 'autonomo' | 'exterior'; convenio: string | null; categoria: string | null; email: string | null; cbu: string | null; obraSocial: string | null; notas: string | null; activo: boolean; sueldoVigente?: string | null }
export const MODALIDAD: Record<Empleado['modalidad'], string> = { dependencia: 'Relación de dependencia', autonomo: 'Autónomo', exterior: 'Exterior' };
export const TIPOS_LICENCIA: Record<string, string> = { vacaciones: 'Vacaciones', enfermedad: 'Enfermedad', estudio: 'Examen / estudio', maternidad: 'Maternidad', paternidad: 'Paternidad', matrimonio: 'Matrimonio', fallecimiento: 'Fallecimiento de familiar', sin_goce: 'Sin goce de sueldo', otra: 'Otra' };

export interface FilaPayroll { nombre: string; fechaIngreso: string; periodo: string; bruto: number | null }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Período de una hoja del payroll ("NOVIEMBRE 2026", "JULIO 2026 mes"). Las hojas de vacaciones o SAC
 * ("... VAC", "... sac") no son el sueldo del mes y devuelven null.
 */
export function periodoDeHoja(nombre: string): string | null {
  const n = sinTildes(nombre).replace(/setiembre/, 'septiembre');
  if (/\b(vac|sac)\b/.test(n)) return null;
  const m = n.match(/([a-z]+)\s+(\d{4})/);
  if (!m) return null;
  const i = MESES.indexOf(m[1]);
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, '0')}`;
}

const aFecha = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const m = String(v ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/** Lee una hoja del payroll: busca la fila "Nombre y Apellido", "Fecha Ingreso", "Sueldo Bruto Recibo" y sigue hasta "TOTAL". */
export function leerHojaPayroll(periodo: string, filas: unknown[][]): FilaPayroll[] {
  const norm = (c: unknown) => sinTildes(String(c ?? '')).replace(/[^a-z]/g, '');
  const h = filas.findIndex((f) => f.some((c) => norm(c) === 'nombreyapellido'));
  if (h < 0) return [];
  const col = (nombre: string) => filas[h].findIndex((c) => norm(c).startsWith(nombre));
  const iN = col('nombreyapellido');
  const iF = col('fechaingreso');
  const iB = col('sueldobruto');
  const out: FilaPayroll[] = [];
  for (const f of filas.slice(h + 1)) {
    const nombre = String(f[iN] ?? '').replace(/\s+/g, ' ').trim();
    if (!nombre) continue;
    if (/^total/i.test(nombre)) break;
    const fechaIngreso = aFecha(f[iF]);
    if (!fechaIngreso) continue;
    const b = typeof f[iB] === 'number' ? (f[iB] as number) : null;
    out.push({ nombre, fechaIngreso, periodo, bruto: b && b > 0 ? Math.round(b * 100) / 100 : null });
  }
  return out;
}
