import { type ReactNode, useMemo, useState } from 'react';
import { hoyIso } from '../lib/formato';

/**
 * Barra de filtros de las listas, como en APPLYSYS: texto libre (nombre, número, detalle),
 * período rápido o entre fechas, y los filtros propios de cada pantalla.
 */
export type Periodo = 'todo' | 'mes' | 'mes-anterior' | 'anio' | 'fechas';
const PERIODOS: Record<Periodo, string> = { todo: 'Todas las fechas', mes: 'Este mes', 'mes-anterior': 'Mes anterior', anio: 'Este año', fechas: 'Entre fechas…' };

export const normalizarTexto = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function rangoDe(p: Periodo, desde: string, hasta: string, hoy = hoyIso()): [string, string] {
  const [a, m] = hoy.split('-').map(Number);
  const ultimo = (y: number, mm: number) => new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10);
  const mes = (y: number, mm: number) => `${y}-${String(mm).padStart(2, '0')}`;
  if (p === 'mes') return [`${mes(a, m)}-01`, ultimo(a, m)];
  if (p === 'mes-anterior') { const y = m === 1 ? a - 1 : a; const mm = m === 1 ? 12 : m - 1; return [`${mes(y, mm)}-01`, ultimo(y, mm)]; }
  if (p === 'anio') return [`${a}-01-01`, `${a}-12-31`];
  if (p === 'fechas') return [desde || '0000-01-01', hasta || '9999-12-31'];
  return ['0000-01-01', '9999-12-31'];
}

export function useFiltros(inicial: { periodo?: Periodo; desde?: string; hasta?: string } = {}) {
  const [texto, setTexto] = useState('');
  const [periodo, setPeriodo] = useState<Periodo>(inicial.periodo ?? 'todo');
  const [desde, setDesde] = useState(inicial.desde ?? '');
  const [hasta, setHasta] = useState(inicial.hasta ?? '');
  const [d, h] = rangoDe(periodo, desde, hasta);
  const t = normalizarTexto(texto.trim());
  const pasa = useMemo(
    () => (fechaIso: string | null | undefined, ...campos: (string | number | null | undefined)[]) => {
      if (fechaIso && (fechaIso < d || fechaIso > h)) return false;
      if (!t) return true;
      // Cada palabra tiene que estar en alguno de los campos: "claro 0007" encuentra la factura 0007 de Claro
      const todo = normalizarTexto(campos.filter((c) => c !== null && c !== undefined).join(' '));
      return t.split(/\s+/).every((p) => todo.includes(p));
    },
    [d, h, t],
  );
  const activos = (t ? 1 : 0) + (periodo !== 'todo' ? 1 : 0);
  const limpiar = () => { setTexto(''); setPeriodo('todo'); setDesde(''); setHasta(''); };
  return { texto, setTexto, periodo, setPeriodo, desde, setDesde, hasta, setHasta, rango: [d, h] as const, pasa, activos, limpiar };
}

const control = 'h-10 rounded-md border border-linea bg-white px-3 text-sm focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15';

export function BarraFiltros({ f, placeholder, children, resultado, sinPeriodo }: { f: ReturnType<typeof useFiltros>; placeholder: string; children?: ReactNode; resultado?: ReactNode; sinPeriodo?: boolean }) {
  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="search">
        <label className="relative min-w-0 flex-[1_1_260px]">
          <span className="sr-only">Buscar</span>
          <svg viewBox="0 0 16 16" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-texto-suave" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="5" /><path d="m11 11 3 3" /></svg>
          <input type="search" value={f.texto} onChange={(e) => f.setTexto(e.target.value)} placeholder={placeholder} className={`${control} w-full pl-9`} />
        </label>
        {!sinPeriodo && <><label className="sr-only" htmlFor="filtro-periodo">Período</label>
        <select id="filtro-periodo" value={f.periodo} onChange={(e) => f.setPeriodo(e.target.value as Periodo)} className={control}>
          {Object.entries(PERIODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></>}
        {!sinPeriodo && f.periodo === 'fechas' && (
          <>
            <input type="date" aria-label="Desde" value={f.desde} onChange={(e) => f.setDesde(e.target.value)} className={control} />
            <input type="date" aria-label="Hasta" value={f.hasta} onChange={(e) => f.setHasta(e.target.value)} className={control} />
          </>
        )}
        {children}
        {f.activos > 0 && <button type="button" onClick={f.limpiar} className="h-10 px-2 text-sm text-tinta hover:underline">Limpiar</button>}
      </div>
      {resultado && <p className="text-sm tabular-nums text-texto-suave">{resultado}</p>}
    </div>
  );
}

/** Un filtro de lista desplegable para la barra (cuenta, tipo, origen…). */
export function FiltroOpciones({ etiqueta, valor, alCambiar, opciones, todas }: { etiqueta: string; valor: string; alCambiar: (v: string) => void; opciones: [string, string][]; todas: string }) {
  return (
    <>
      <select aria-label={etiqueta} value={valor} onChange={(e) => alCambiar(e.target.value)} className={`${control} max-w-[16rem]`}>
        <option value="">{todas}</option>
        {opciones.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </>
  );
}
