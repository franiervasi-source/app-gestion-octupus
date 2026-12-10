import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Grafico } from '../../componentes/Grafico';
import { Campo, Encabezado, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { etiquetaMes } from '../../lib/ventas';
import { MESES } from './Eerr';

interface Resumen {
  anio: number;
  mesesConDatos: number;
  ingresos: { meses: number[]; total: number };
  resultado: { meses: number[]; total: number };
  margen: number | null;
  clientes: { cliente: string; total: number }[];
  egresos: { categoria: string; total: number }[];
  caja: { cuenta: string; moneda: string; saldo: string; sinSaldoInicial: boolean }[];
  cobranza: { mes: string; moneda: string; importe: number; atrasado: boolean }[];
  tipoCambio: (number | null)[] | null;
}
const anioActual = new Date().getFullYear();

/** Una pantalla para accionistas: cómo viene el año, en dólares. */
export function Accionistas() {
  const { sociedad } = useSesion();
  const [anio, setAnio] = useState(anioActual);
  const q = useQuery({ queryKey: ['gestion-resumen', sociedad?.id, anio], queryFn: () => api<Resumen>(`/gestion/resumen?anio=${anio}`) });
  const r = q.data;
  const n = r ? Math.max(1, Math.max(...r.ingresos.meses.map((v, i) => (v ? i + 1 : 0)), ...r.resultado.meses.map((v, i) => (v ? i + 1 : 0)))) : 12;
  const series = useMemo(() => (r ? [
    { nombre: 'Ingresos', tipo: 'barra' as const, valores: r.ingresos.meses.slice(0, n), color: '#2B2470' },
    { nombre: 'Resultado', tipo: 'barra' as const, valores: r.resultado.meses.slice(0, n), color: '#1E7A4C' },
  ] : []), [r, n]);
  const tcHoy = r?.tipoCambio?.filter(Boolean).at(-1) ?? null;
  const cajaUsd = r && tcHoy ? r.caja.reduce((a, c) => a + (c.moneda === 'USD' ? Number(c.saldo) : Number(c.saldo) / tcHoy), 0) : null;
  const maxCli = r?.clientes[0]?.total ?? 1;
  const maxEg = Math.abs(r?.egresos[0]?.total ?? 1);

  return (
    <>
      <Encabezado titulo="Vista de accionistas" descripcion={`Cómo viene ${anio} en dólares${sociedad ? ` en ${sociedad.razonSocial}` : ', todas las sociedades'}. Fuente: movimientos de bancos y cajas.`} acciones={<div className="w-28"><Campo etiqueta="Año"><Selector value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{[anioActual + 1, anioActual, anioActual - 1].map((a) => <option key={a}>{a}</option>)}</Selector></Campo></div>} />
      {!r ? <p className="text-texto-suave">Cargando…</p> : (
        <>
          <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador titulo="Ingresos del año" valor={`US$ ${numero(r.ingresos.total, 0)}`} nota={`promedio US$ ${numero(r.ingresos.total / n, 0)} por mes`} />
            <Indicador titulo="Resultado del año" valor={`US$ ${numero(r.resultado.total, 0)}`} tono={r.resultado.total >= 0 ? 'positivo' : 'negativo'} nota={r.margen !== null ? `margen ${numero(r.margen * 100, 1)} %` : ''} />
            {r.caja.some((c) => c.sinSaldoInicial) ? (
              <Indicador titulo="Caja y bancos hoy" valor="—" nota={<Link to="/caja/cuentas" className="text-tinta underline">Falta cargar el saldo inicial de {r.caja.filter((c) => c.sinSaldoInicial).length} cuentas</Link>} />
            ) : (
              <Indicador titulo="Caja y bancos hoy" valor={cajaUsd !== null ? `US$ ${numero(cajaUsd, 0)}` : '—'} nota={r.caja.length ? `${r.caja.length} cuentas` : 'Elegí una sociedad'} />
            )}
            <Indicador titulo="Por cobrar" valor={`US$ ${numero(r.cobranza.filter((c) => c.moneda === 'USD').reduce((a, c) => a + c.importe, 0), 0)}`} nota={r.cobranza.some((c) => c.atrasado) ? `US$ ${numero(r.cobranza.filter((c) => c.atrasado && c.moneda === 'USD').reduce((a, c) => a + c.importe, 0), 0)} atrasado` : 'nada atrasado'} tono={r.cobranza.some((c) => c.atrasado) ? 'atencion' : undefined} />
          </section>
          <section className="mb-6 rounded-lg border border-linea bg-white p-4">
            <h2 className="mb-2">Ingresos y resultado por mes</h2>
            <Grafico etiquetas={MESES.slice(0, n)} series={series} prefijo="US$ " />
          </section>
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="rounded-lg border border-linea bg-white p-4">
              <h2 className="mb-3">Principales clientes</h2>
              <ul className="space-y-2 text-sm">
                {r.clientes.map((c) => (
                  <li key={c.cliente}>
                    <span className="flex justify-between"><span>{c.cliente}</span><span className="tabular-nums">US$ {numero(c.total, 0)}</span></span>
                    <span className="mt-1 block h-1.5 rounded bg-tinta" style={{ width: `${Math.max(2, (c.total / maxCli) * 100)}%` }} />
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg border border-linea bg-white p-4">
              <h2 className="mb-3">En qué se gasta</h2>
              <ul className="space-y-2 text-sm">
                {r.egresos.map((c) => (
                  <li key={c.categoria}>
                    <span className="flex justify-between"><span>{c.categoria}</span><span className="tabular-nums">US$ {numero(-c.total, 0)}</span></span>
                    <span className="mt-1 block h-1.5 rounded bg-tinta-100" style={{ width: `${Math.max(2, (Math.abs(c.total) / maxEg) * 100)}%` }} />
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg border border-linea bg-white p-4">
              <h2 className="mb-3">Cobranza de los próximos meses</h2>
              <ul className="divide-y divide-linea text-sm">
                {r.cobranza.map((c) => (
                  <li key={c.mes + c.moneda} className="flex justify-between py-1.5"><span className={c.atrasado ? 'text-negativo' : ''}>{c.atrasado ? 'Atrasado' : etiquetaMes(`${c.mes}-01`)}</span><span className="tabular-nums">{c.moneda} {numero(c.importe, 0)}</span></li>
                ))}
                {!r.cobranza.length && <li className="py-1.5 text-texto-suave">Sin datos de facturación.</li>}
              </ul>
              <Link to="/ventas/proyectada" className="mt-2 inline-block text-sm text-tinta hover:underline">Ver detalle</Link>
            </section>
          </div>
        </>
      )}
    </>
  );
}

function Indicador({ titulo, valor, nota, tono }: { titulo: string; valor: string; nota?: ReactNode; tono?: 'positivo' | 'negativo' | 'atencion' }) {
  const c = tono === 'positivo' ? 'text-positivo' : tono === 'negativo' ? 'text-negativo' : tono === 'atencion' ? 'text-atencion' : '';
  return (
    <div className="rounded-lg border border-linea bg-white px-4 py-3">
      <p className="text-xs text-texto-suave">{titulo}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${c}`}>{valor}</p>
      {nota && <p className="text-xs text-texto-suave">{nota}</p>}
    </div>
  );
}
