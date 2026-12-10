import { useQuery } from '@tanstack/react-query';
import { Fragment, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Grafico } from '../../componentes/Grafico';
import { Aviso, Boton, Campo, Encabezado, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

export interface Eerr {
  anio: number;
  fuente?: 'caja' | 'erp';
  datosHasta?: string | null;
  moneda: string;
  tipoCambio: (number | null)[] | null;
  filas: { categoria: string; subcategoria: string | null; meses: number[]; total: number; excluida: boolean }[];
  ingresos: { meses: number[]; total: number };
  resultado: { meses: number[]; total: number };
  sinClasificar: { meses: number[]; total: number };
}
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const anioActual = new Date().getFullYear();

/** Estado de resultados de gestión por mes, a partir de los movimientos de caja y bancos clasificados. */
export function EerrGestion() {
  const { sociedad } = useSesion();
  const [anio, setAnio] = useState(anioActual);
  const [moneda, setMoneda] = useState<'local' | 'USD'>(sociedad ? 'local' : 'USD');
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set(['Ingresos']));
  const [params, setParams] = useSearchParams();
  const fuente: 'caja' | 'erp' = params.get('fuente') === 'erp' ? 'erp' : 'caja';
  const elegirFuente = (f: 'caja' | 'erp') => { const p = new URLSearchParams(params); if (f === 'erp') p.set('fuente', 'erp'); else p.delete('fuente'); setParams(p, { replace: true }); };
  const q = useQuery({ queryKey: ['gestion-eerr', sociedad?.id, anio, moneda, fuente], queryFn: () => api<Eerr>(`/gestion/eerr?anio=${anio}&moneda=${moneda}&fuente=${fuente}`) });
  const e = q.data;
  const ultimoMes = useMemo(() => (e ? Math.max(...e.filas.flatMap((f) => f.meses.map((v, i) => (v ? i : -1)))) : 11), [e]);
  const cols = MESES.slice(0, Math.max(ultimoMes + 1, 1));
  const pre = e?.moneda === 'USD' ? 'US$ ' : '$ ';
  const egresos = useMemo(() => (e ? e.resultado.meses.map((r, i) => r - e.ingresos.meses[i]) : []), [e]);
  const series = useMemo(
    () => (e ? [
      { nombre: 'Ingresos', tipo: 'barra' as const, valores: e.ingresos.meses.slice(0, cols.length), color: '#2B2470' },
      { nombre: 'Egresos', tipo: 'barra' as const, valores: egresos.slice(0, cols.length).map((v) => -v), color: '#B8B3DE' },
      { nombre: 'Resultado', tipo: 'linea' as const, valores: e.resultado.meses.slice(0, cols.length), color: '#1E7A4C' },
    ] : []),
    [e, egresos, cols.length],
  );
  const alternar = (c: string) => { const s = new Set(abiertas); if (s.has(c)) s.delete(c); else s.add(c); setAbiertas(s); };
  const exportar = () =>
    e && descargarCsv(`eerr-${fuente === 'erp' ? 'contable' : 'gestion'}-${sociedad?.codigo ?? 'consolidado'}-${anio}-${e.moneda}.csv`, [
      ['Categoría', 'Subcategoría', ...cols, 'Total'],
      ...e.filas.map((f) => [f.categoria, f.subcategoria ?? `Total ${f.categoria}`, ...f.meses.slice(0, cols.length).map((v) => csvNumero(v)), csvNumero(f.total)]),
      ['Resultado', '', ...e.resultado.meses.slice(0, cols.length).map((v) => csvNumero(v)), csvNumero(e.resultado.total)],
    ]);
  const categorias = e ? e.filas.filter((f) => f.subcategoria === null) : [];

  return (
    <>
      <Encabezado
        titulo={fuente === 'erp' ? 'EERR contable' : 'EERR de gestión'}
        descripcion={`${fuente === 'erp' ? 'Ingresos y gastos devengados por mes, según el libro diario exportado del ERP (sin asientos de apertura ni cierre).' : 'Ingresos y egresos por mes según los movimientos de bancos y cajas clasificados.'}${sociedad ? '' : ' Vista consolidada de todas las sociedades, en dólares.'}`}
        acciones={<Boton variante="secundario" onClick={exportar} disabled={!e?.filas.length}>Descargar</Boton>}
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex rounded border border-linea bg-white p-0.5 text-sm" role="group" aria-label="Fuente">
          {([['caja', 'Bancos (cobrado y pagado)'], ['erp', 'Contabilidad del ERP (devengado)']] as const).map(([f, t]) => <button key={f} type="button" aria-pressed={fuente === f} onClick={() => elegirFuente(f)} className={`rounded px-3 py-1.5 ${fuente === f ? 'bg-tinta text-white' : 'text-texto-suave'}`}>{t}</button>)}
        </div>
        <div className="w-28"><Campo etiqueta="Año"><Selector value={anio} onChange={(ev) => setAnio(Number(ev.target.value))}>{[anioActual + 1, anioActual, anioActual - 1, anioActual - 2].map((a) => <option key={a}>{a}</option>)}</Selector></Campo></div>
        {sociedad && (
          <div className="flex rounded border border-linea bg-white p-0.5 text-sm" role="group" aria-label="Moneda">
            {(['local', 'USD'] as const).map((m) => <button key={m} type="button" aria-pressed={moneda === m} onClick={() => setMoneda(m)} className={`rounded px-3 py-1.5 ${moneda === m ? 'bg-tinta text-white' : 'text-texto-suave'}`}>{m === 'local' ? sociedad.monedaFuncional : 'Dólares'}</button>)}
          </div>
        )}
        {fuente === 'erp' && e?.datosHasta && <p className="text-xs text-texto-suave">Datos del ERP hasta el {e.datosHasta.split('-').reverse().join('/')}. <Link to="/contabilidad/erp" className="text-tinta underline">Subir más</Link></p>}
        {e?.moneda === 'USD' && fuente === 'caja' && e.tipoCambio && <p className="text-xs text-texto-suave">Convertido con el BNA vendedor promedio de cada mes.</p>}
      </div>
      {e && fuente === 'caja' && e.sinClasificar.total !== 0 && <div className="mb-4"><Aviso tipo="atencion">Hay movimientos sin rubro por {pre}{numero(e.sinClasificar.total, 0)} que no están en este EERR. <Link to="/caja" className="font-medium underline">Clasificarlos</Link></Aviso></div>}
      {e && fuente === 'erp' && e.sinClasificar.total !== 0 && <div className="mb-4"><Aviso tipo="atencion">Hay cuentas de resultado marcadas para no ir al EERR por {pre}{numero(e.sinClasificar.total, 0)}. <Link to="/contabilidad/erp" className="font-medium underline">Revisar la agrupación</Link></Aviso></div>}
      {!e?.filas.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">{q.isLoading ? 'Cargando…' : fuente === 'erp' ? <>No hay datos del ERP en {anio}. <Link to="/contabilidad/erp" className="text-tinta underline">Subí el libro diario exportado de APPLYSYS</Link>.</> : <>No hay movimientos clasificados en {anio}. <Link to="/caja" className="text-tinta underline">Importá los movimientos de los bancos</Link>.</>}</div>
      ) : (
        <>
          <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Ingresos', e.ingresos.total], ['Egresos', e.resultado.total - e.ingresos.total], ['Resultado', e.resultado.total], ['Margen', e.ingresos.total ? e.resultado.total / e.ingresos.total : 0]].map(([t, v], i) => (
              <div key={t as string} className="rounded-lg border border-linea bg-white px-4 py-3">
                <dt className="text-xs text-texto-suave">{t} {anio}</dt>
                <dd className={`mt-1 text-xl font-semibold tabular-nums ${i === 2 ? (Number(v) >= 0 ? 'text-positivo' : 'text-negativo') : ''}`}>{i === 3 ? `${numero(Number(v) * 100, 1)} %` : `${pre}${numero(v as number, 0)}`}</dd>
              </div>
            ))}
          </dl>
          <div className="mb-6 rounded-lg border border-linea bg-white p-4"><Grafico etiquetas={cols} series={series} prefijo={pre} /></div>
          <div className="overflow-x-auto rounded border border-linea bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-linea bg-superficie/60 text-texto-suave">
                  <th className="sticky left-0 min-w-[13rem] bg-superficie px-3 py-2 text-left font-medium">Rubro</th>
                  {cols.map((m) => <th key={m} className="px-2 py-2 text-right font-medium">{m}</th>)}
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {categorias.map((c) => (
                  <Fragment key={c.categoria}>
                    <tr className={`border-b border-linea ${c.excluida ? 'text-texto-suave' : ''}`}>
                      <th scope="row" className="sticky left-0 bg-white px-3 py-1.5 text-left font-semibold">
                        <button type="button" onClick={() => alternar(c.categoria)} aria-expanded={abiertas.has(c.categoria)} className="flex items-center gap-1.5">
                          <span className="inline-block w-3 text-texto-suave">{abiertas.has(c.categoria) ? '▾' : '▸'}</span>{c.categoria}{c.excluida && <span className="text-xs font-normal"> (no suma)</span>}
                        </button>
                      </th>
                      {c.meses.slice(0, cols.length).map((v, i) => <td key={i} className={`px-2 py-1.5 text-right font-medium tabular-nums ${v < 0 ? 'text-texto' : ''}`}>{v ? numero(v, 0) : ''}</td>)}
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{numero(c.total, 0)}</td>
                    </tr>
                    {abiertas.has(c.categoria) && e.filas.filter((f) => f.categoria === c.categoria && f.subcategoria).sort((a, b) => Math.abs(b.total) - Math.abs(a.total)).map((f) => (
                      <tr key={f.subcategoria} className="border-b border-linea text-texto-suave">
                        <th scope="row" className="sticky left-0 bg-white px-3 py-1 pl-9 text-left font-normal">{f.subcategoria}</th>
                        {f.meses.slice(0, cols.length).map((v, i) => <td key={i} className="px-2 py-1 text-right tabular-nums">{v ? numero(v, 0) : ''}</td>)}
                        <td className="px-3 py-1 text-right tabular-nums">{numero(f.total, 0)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                <tr className="border-t-2 border-tinta/30 bg-tinta-50 font-semibold">
                  <th scope="row" className="sticky left-0 bg-tinta-50 px-3 py-2 text-left">Resultado</th>
                  {e.resultado.meses.slice(0, cols.length).map((v, i) => <td key={i} className={`px-2 py-2 text-right tabular-nums ${v < 0 ? 'text-negativo' : 'text-positivo'}`}>{numero(v, 0)}</td>)}
                  <td className={`px-3 py-2 text-right tabular-nums ${e.resultado.total < 0 ? 'text-negativo' : 'text-positivo'}`}>{numero(e.resultado.total, 0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
