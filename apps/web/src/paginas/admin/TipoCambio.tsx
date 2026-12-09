import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, SVGRenderer]);

interface Cotizacion { id: string; fecha: string; moneda: string; monedaBase: string; tipo: string; valor: string; fuente: string | null }
interface TipoCot { codigo: string; nombre: string }

const COLORES = ['#2B2470', '#1E7A4C', '#9A5B00', '#566173', '#B42318'];

export function TipoCambio() {
  const { puede } = useSesion();
  const [moneda, setMoneda] = useState('USD');
  const [base, setBase] = useState('ARS');
  const [desde, setDesde] = useState(`${hoyIso().slice(0, 4)}-01-01`);
  const [cargando, setCargando] = useState(false);
  const tipos = useQuery({ queryKey: ['tipos-cotizacion'], queryFn: () => api<TipoCot[]>('/tipo-cambio/tipos') });
  const serie = useQuery({ queryKey: ['cotizaciones', moneda, base, desde], queryFn: () => api<Cotizacion[]>(`/tipo-cambio?moneda=${moneda}&monedaBase=${base}&desde=${desde}`) });
  const nombreTipo = (c: string) => tipos.data?.find((t) => t.codigo === c)?.nombre ?? c;

  return (
    <>
      <Encabezado
        titulo="Tipo de cambio"
        descripcion="Cada cotización queda guardada con su fecha: los reportes usan la que regía en el día de cada operación. Corregir un valor no borra el anterior, queda en la auditoría."
        acciones={puede('plataforma:tipo_cambio_editar') && <Boton onClick={() => setCargando(true)}>Cargar cotizaciones</Boton>}
      />
      <div className="mb-6 flex flex-wrap gap-3">
        <Campo etiqueta="Moneda"><Selector value={moneda} onChange={(e) => setMoneda(e.target.value)}><option>USD</option><option>MXN</option><option>COP</option></Selector></Campo>
        <Campo etiqueta="Expresada en"><Selector value={base} onChange={(e) => setBase(e.target.value)}><option>ARS</option><option>MXN</option><option>USD</option></Selector></Campo>
        <Campo etiqueta="Desde"><Entrada type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
      </div>
      {serie.isError && <Aviso tipo="error">{mensajeDeError(serie.error)}</Aviso>}
      {serie.data && serie.data.length > 1 && <GraficoEvolucion datos={serie.data} nombreTipo={nombreTipo} titulo={`${moneda} en ${base}`} />}
      <Tabla
        filas={[...(serie.data ?? [])].reverse()}
        clave={(c) => c.id}
        vacio={`No hay cotizaciones de ${moneda} en ${base} desde el ${fecha(desde)}.`}
        columnas={[
          { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
          { titulo: 'Tipo', celda: (c) => nombreTipo(c.tipo) },
          { titulo: `${base} por ${moneda}`, numerica: true, celda: (c) => numero(c.valor, 2) },
          { titulo: 'Fuente', celda: (c) => <span className="text-texto-suave">{c.fuente}</span> },
        ]}
      />
      <Dialogo abierto={cargando} titulo="Cargar cotizaciones" alCerrar={() => setCargando(false)} ancho="max-w-xl">
        <FormCarga tipos={tipos.data ?? []} alListo={() => setCargando(false)} />
      </Dialogo>
    </>
  );
}

/** Línea por tipo de cotización. Se dibuja con ECharts en SVG, que se ve nítido y se puede exportar. */
function GraficoEvolucion({ datos, nombreTipo, titulo }: { datos: Cotizacion[]; nombreTipo: (c: string) => string; titulo: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const series = useMemo(() => {
    const porTipo = new Map<string, [string, number][]>();
    for (const c of datos) (porTipo.get(c.tipo) ?? porTipo.set(c.tipo, []).get(c.tipo)!).push([c.fecha, Number(c.valor)]);
    return [...porTipo.entries()];
  }, [datos]);
  useEffect(() => {
    if (!ref.current) return;
    const g = echarts.init(ref.current, undefined, { renderer: 'svg' });
    g.setOption({
      textStyle: { fontFamily: 'IBM Plex Sans' },
      grid: { left: 56, right: 24, top: 36, bottom: 32 },
      legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 3, textStyle: { color: '#566173' } },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => numero(v, 2) },
      xAxis: { type: 'time', axisLine: { lineStyle: { color: '#DDE2E8' } }, axisLabel: { color: '#566173', formatter: '{dd}/{MM}' } },
      yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#EEF1F4' } }, axisLabel: { color: '#566173', formatter: (v: number) => numero(v, 0) } },
      series: series.map(([tipo, puntos], i) => ({ name: nombreTipo(tipo), type: 'line', data: puntos, showSymbol: puntos.length < 40, symbolSize: 5, lineStyle: { width: 2, color: COLORES[i % COLORES.length] }, itemStyle: { color: COLORES[i % COLORES.length] } })),
    });
    const ajustar = () => g.resize();
    window.addEventListener('resize', ajustar);
    return () => {
      window.removeEventListener('resize', ajustar);
      g.dispose();
    };
  }, [series, nombreTipo, titulo]);
  return <div ref={ref} className="mb-6 h-72 rounded border border-linea bg-white p-3" role="img" aria-label={`Evolución del tipo de cambio ${titulo}`} />;
}

/** Carga una cotización o pega varias desde una planilla: una por línea, "fecha valor". */
function FormCarga({ tipos, alListo }: { tipos: TipoCot[]; alListo: () => void }) {
  const qc = useQueryClient();
  const [moneda, setMoneda] = useState('USD');
  const [base, setBase] = useState('ARS');
  const [tipo, setTipo] = useState('BNA_VENDEDOR');
  const [texto, setTexto] = useState(`${fecha(hoyIso())}\t`);
  const [fuente, setFuente] = useState('');
  const { filas, errores } = useMemo(() => interpretar(texto), [texto]);
  const m = useMutation({
    mutationFn: () => api<{ cargadas: number }>('/tipo-cambio', { cuerpo: { cotizaciones: filas.map((f) => ({ ...f, moneda, monedaBase: base, tipo, fuente: fuente || null })) } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cotizaciones'] });
      qc.invalidateQueries({ queryKey: ['tc-vigente'] });
      alListo();
    },
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-3 gap-3">
        <Campo etiqueta="Moneda"><Selector value={moneda} onChange={(e) => setMoneda(e.target.value)}><option>USD</option><option>MXN</option><option>COP</option></Selector></Campo>
        <Campo etiqueta="Expresada en"><Selector value={base} onChange={(e) => setBase(e.target.value)}><option>ARS</option><option>MXN</option><option>USD</option></Selector></Campo>
        <Campo etiqueta="Tipo"><Selector value={tipo} onChange={(e) => setTipo(e.target.value)}>{tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.nombre}</option>)}</Selector></Campo>
      </div>
      <Campo etiqueta="Cotizaciones" ayuda="Una por línea: fecha y valor. Podés pegar dos columnas copiadas de Excel.">
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} className="w-full rounded border border-linea px-3 py-2 text-sm tabular-nums focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15" />
      </Campo>
      <Campo etiqueta="Fuente" ayuda="Opcional. Ej. bna.com.ar"><Entrada value={fuente} onChange={(e) => setFuente(e.target.value)} /></Campo>
      {errores.length > 0 && <Aviso tipo="atencion">No se entienden estas líneas: {errores.join(', ')}</Aviso>}
      <div className="flex items-center justify-between">
        <span className="text-sm text-texto-suave">{filas.length} cotizaciones listas</span>
        <Boton type="submit" ocupado={m.isPending} disabled={!filas.length || errores.length > 0}>Guardar</Boton>
      </div>
    </form>
  );
}

/** "05/12/2026 1.475,50" o "2026-12-05;1475.5" → { fecha: "2026-12-05", valor: 1475.5 } */
export function interpretar(texto: string): { filas: { fecha: string; valor: number }[]; errores: number[] } {
  const filas: { fecha: string; valor: number }[] = [];
  const errores: number[] = [];
  texto.split(/\r?\n/).forEach((linea, i) => {
    const l = linea.trim();
    if (!l) return;
    const partes = l.split(/[\t;]+|\s{2,}|\s(?=[\d.,]+$)/).map((p) => p.trim()).filter(Boolean);
    if (partes.length < 2) return void errores.push(i + 1);
    const f = partes[0].match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const iso = f ? `${f[3]}-${f[2].padStart(2, '0')}-${f[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}$/.test(partes[0]) ? partes[0] : null;
    const v = partes[1].includes(',') ? Number(partes[1].replace(/\./g, '').replace(',', '.')) : Number(partes[1]);
    if (!iso || !(v > 0)) return void errores.push(i + 1);
    filas.push({ fecha: iso, valor: v });
  });
  return { filas, errores };
}
