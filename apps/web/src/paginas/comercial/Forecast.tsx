import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Grafico } from '../../componentes/Grafico';
import { Aviso, Boton, Encabezado, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface ForecastMoneda { moneda: string; meses: { mes: string; total: string; ponderado: string }[] }

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const etiquetaMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

/** Ingresos esperados por mes de las oportunidades abiertas y ganadas, total y ponderado por probabilidad. */
export function Forecast() {
  const { sociedad } = useSesion();
  const q = useQuery({ queryKey: ['comercial-forecast', sociedad?.id], queryFn: () => api<ForecastMoneda[]>('/comercial/forecast') });
  const [moneda, setMoneda] = useState('');
  const actual = q.data?.find((f) => f.moneda === moneda) ?? q.data?.[0];
  const series = useMemo(
    () =>
      actual
        ? [
            { nombre: 'Total si se ganan todas', tipo: 'barra' as const, valores: actual.meses.map((m) => Number(m.total)), color: '#B8B3DE' },
            { nombre: 'Ponderado por probabilidad', tipo: 'barra' as const, valores: actual.meses.map((m) => Number(m.ponderado)), color: '#2B2470' },
          ]
        : [],
    [actual],
  );
  const etiquetas = useMemo(() => actual?.meses.map((m) => etiquetaMes(m.mes)) ?? [], [actual]);
  const total = actual?.meses.reduce((a, m) => a + Number(m.total), 0) ?? 0;
  const ponderado = actual?.meses.reduce((a, m) => a + Number(m.ponderado), 0) ?? 0;
  return (
    <>
      <Encabezado
        titulo="Forecast"
        descripcion="Lo que facturaría cada mes el pipeline: el monto mensual se reparte desde el inicio estimado (o el mes siguiente al cierre) y el monto único cae en el primer mes. Las perdidas no suman."
        acciones={<>
          {(q.data?.length ?? 0) > 1 && <Selector value={actual?.moneda} onChange={(e) => setMoneda(e.target.value)} aria-label="Moneda">{q.data!.map((f) => <option key={f.moneda}>{f.moneda}</option>)}</Selector>}
          {actual && <Boton variante="secundario" onClick={() => descargarCsv(`forecast-${actual.moneda}.csv`, [['Mes', 'Total', 'Ponderado'], ...actual.meses.map((m) => [m.mes, csvNumero(m.total), csvNumero(m.ponderado)])])}>Exportar</Boton>}
        </>}
      />
      {q.isError && <Aviso tipo="error">{mensajeDeError(q.error)}</Aviso>}
      {q.data && !q.data.length && <Aviso>Todavía no hay oportunidades con montos e inicio o cierre estimado.</Aviso>}
      {actual && (
        <>
          <dl className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-linea bg-white p-4"><dt className="text-xs text-texto-suave">Total del pipeline</dt><dd className="text-xl font-semibold tabular-nums">{actual.moneda} {numero(total, 0)}</dd></div>
            <div className="rounded-lg border border-linea bg-white p-4"><dt className="text-xs text-texto-suave">Ponderado</dt><dd className="text-xl font-semibold tabular-nums">{actual.moneda} {numero(ponderado, 0)}</dd></div>
            <div className="rounded-lg border border-linea bg-white p-4"><dt className="text-xs text-texto-suave">Meses con ingresos</dt><dd className="text-xl font-semibold tabular-nums">{actual.meses.length}</dd></div>
          </dl>
          <div className="mb-6 rounded-lg border border-linea bg-white p-4"><Grafico etiquetas={etiquetas} series={series} prefijo={`${actual.moneda} `} /></div>
          <div className="overflow-x-auto rounded border border-linea bg-white">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-linea text-left text-texto-suave"><th className="px-3 py-2 font-medium">Mes</th><th className="px-3 py-2 text-right font-medium">Total</th><th className="px-3 py-2 text-right font-medium">Ponderado</th></tr></thead>
              <tbody>
                {actual.meses.map((m) => <tr key={m.mes} className="border-b border-linea last:border-0"><td className="px-3 py-1.5">{etiquetaMes(m.mes)}</td><td className="px-3 py-1.5 text-right tabular-nums">{numero(m.total, 0)}</td><td className="px-3 py-1.5 text-right tabular-nums">{numero(m.ponderado, 0)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
