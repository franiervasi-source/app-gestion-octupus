import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { numero, porcentaje } from '../../lib/formato';
import { type FilaReporte, leerHoja } from '../../lib/proyectos';
import { useSesion } from '../../lib/sesion';

const PESTANAS = [
  { a: '/proyectos', t: 'Tablero del mes', fin: true },
  { a: '/proyectos/horas', t: 'Carga de horas' },
  { a: '/proyectos/margen', t: 'Margen real' },
  { a: '/proyectos/lista', t: 'Proyectos' },
];
export const mesActual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

export interface ProyectoT { id: string; codigo: string; cliente: string | null; tipo: string; unidad: string | null; contratadas: number; entregadas: number; ratio: number | null; gap: number; estado: 'sin_contrato' | 'debajo' | 'en_linea' | 'excedido'; personas: { empleadoId: string; horas: number }[] }
export interface PersonaT { id: string; nombre: string; capacidad: number; entregadas: number; aClientes: number; ocupacion: number | null; facturable: number | null; sobrecargada: boolean; proyectos: { proyectoId: string; horas: number }[] }
export interface Tablero { periodo: string; proyectos: ProyectoT[]; personas: PersonaT[]; unidades: { unidad: string; contratadas: number; aClientes: number; id: number; estructura: number; cobertura: number | null }[] }

export function Proyectos() {
  const { sociedad } = useSesion();
  return (
    <>
      <nav aria-label="Secciones de proyectos" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          {PESTANAS.map((p) => <li key={p.a}><NavLink end={p.fin} to={p.a} className={({ isActive }) => `-mb-px inline-block border-b-2 px-3 py-2.5 ${isActive ? 'border-tinta font-medium text-tinta' : 'border-transparent text-texto-suave hover:text-texto'}`}>{p.t}</NavLink></li>)}
        </ul>
      </nav>
      {sociedad ? <Outlet /> : <Aviso tipo="info">Los proyectos son de cada sociedad. Elegí una en el selector de arriba a la derecha.</Aviso>}
    </>
  );
}

const ESTADO = { debajo: { t: 'Debajo del contrato', tono: 'atencion' as const }, en_linea: { t: 'En línea', tono: 'positivo' as const }, excedido: { t: 'Excedido', tono: 'negativo' as const }, sin_contrato: { t: 'Sin contrato', tono: 'neutro' as const } };

export function TableroProyectos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState(mesActual());
  const [importar, setImportar] = useState(false);
  const t = useQuery({ queryKey: ['proy-tablero', sociedad?.id, periodo], queryFn: () => api<Tablero>(`/proyectos/tablero?periodo=${periodo}`) });
  const nombre = useMemo(() => new Map((t.data?.personas ?? []).map((p) => [p.id, p.nombre])), [t.data]);
  const clientes = (t.data?.proyectos ?? []).filter((p) => p.tipo === 'cliente');
  const otros = (t.data?.proyectos ?? []).filter((p) => p.tipo !== 'cliente' && p.entregadas > 0);
  return (
    <>
      <Encabezado titulo="Proyectos y horas" descripcion="Por mes: cuántas horas se entregaron a cada contrato contra lo contratado, y cuánto de su capacidad usó cada persona." acciones={puede('proyectos:editar') && <Boton variante="secundario" onClick={() => setImportar(true)}>Importar reporte de horas</Boton>} />
      <div className="mb-5 w-48"><Campo etiqueta="Mes"><Entrada type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} /></Campo></div>
      {!!t.data?.unidades.length && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {t.data.unidades.filter((u) => u.contratadas || u.aClientes || u.id).map((u) => (
            <div key={u.unidad} className="rounded-lg border border-linea bg-white px-4 py-3">
              <p className="text-xs text-texto-suave">{u.unidad}</p>
              <p className="text-lg font-semibold tabular-nums">{u.cobertura !== null ? porcentaje(u.cobertura, 0) : '—'} <span className="text-xs font-normal text-texto-suave">del contrato</span></p>
              <p className="text-xs text-texto-suave tabular-nums">{numero(u.aClientes, 0)} de {numero(u.contratadas, 0)} h · I+D {numero(u.id, 0)} h</p>
            </div>
          ))}
        </div>
      )}
      <section className="mb-8">
        <h2 className="mb-3">Contratos</h2>
        <Tabla filas={clientes} clave={(p) => p.id} vacio="No hay proyectos de clientes. Importá el reporte de horas o creá los proyectos." columnas={[
          { titulo: 'Proyecto', celda: (p) => <><span className="font-medium">{p.codigo}</span>{p.unidad && <span className="block text-xs text-texto-suave">{p.unidad}</span>}</> },
          { titulo: 'Contratadas', numerica: true, celda: (p) => (p.contratadas ? numero(p.contratadas, 0) : '—') },
          { titulo: 'Entregadas', numerica: true, celda: (p) => numero(p.entregadas, 0) },
          { titulo: 'Cobertura', numerica: true, celda: (p) => (p.ratio !== null ? porcentaje(p.ratio, 0) : '') },
          { titulo: 'Diferencia', numerica: true, celda: (p) => (p.contratadas ? <span className={p.gap < 0 ? 'text-atencion' : ''}>{p.gap > 0 ? '+' : ''}{numero(p.gap, 0)} h</span> : '') },
          { titulo: 'Estado', celda: (p) => <Insignia tono={ESTADO[p.estado].tono}>{ESTADO[p.estado].t}</Insignia> },
          { titulo: 'Quiénes', celda: (p) => <span className="text-xs text-texto-suave">{p.personas.map((x) => `${(nombre.get(x.empleadoId) ?? '').split(' ').slice(-1)[0]} ${numero(x.horas, 0)}`).join(' · ')}</span> },
        ]} />
        {otros.length > 0 && <p className="mt-2 text-sm text-texto-suave">Además: {otros.map((p) => `${p.codigo} ${numero(p.entregadas, 0)} h`).join(' · ')}</p>}
      </section>
      <section>
        <h2 className="mb-3">Personas</h2>
        <Tabla filas={t.data?.personas ?? []} clave={(p) => p.id} vacio="Sin horas ni capacidad cargadas este mes." columnas={[
          { titulo: 'Persona', celda: (p) => p.nombre },
          { titulo: 'Capacidad', numerica: true, celda: (p) => (p.capacidad ? numero(p.capacidad, 0) : '—') },
          { titulo: 'Entregadas', numerica: true, celda: (p) => numero(p.entregadas, 0) },
          { titulo: 'A clientes', numerica: true, celda: (p) => numero(p.aClientes, 0) },
          { titulo: 'Ocupación', numerica: true, celda: (p) => (p.ocupacion !== null ? <span className={p.sobrecargada ? 'font-medium text-negativo' : ''}>{porcentaje(p.ocupacion, 0)}</span> : '') },
          { titulo: 'Facturable', numerica: true, celda: (p) => (p.facturable !== null ? porcentaje(p.facturable, 0) : '') },
          { titulo: '', celda: (p) => p.sobrecargada && <Insignia tono="negativo">Sobrecargada</Insignia> },
        ]} />
      </section>
      <Dialogo abierto={importar} titulo="Importar reporte de horas" alCerrar={() => setImportar(false)} ancho="max-w-xl">
        <ImportarReporte alListo={() => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('proy') })} />
      </Dialogo>
    </>
  );
}

function ImportarReporte({ alListo }: { alListo: () => void }) {
  const [datos, setDatos] = useState<{ entregadas: FilaReporte[]; contratadas: FilaReporte[]; capacidad: FilaReporte[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api<{ proyectosNuevos: number; horas: number; contratadas: number; capacidad: number; sinLegajo: string[] }>('/proyectos/importar', { cuerpo: datos }), onSuccess: alListo });
  const leer = async (f: File) => {
    setError(null);
    setDatos(null);
    m.reset();
    try {
      const { default: leerExcel, readSheetNames } = await import('read-excel-file');
      const hojas = await readSheetNames(f);
      const hoja = async (re: RegExp) => { const n = hojas.find((h) => re.test(h)); return n ? leerHoja((await leerExcel(f, { sheet: n })) as unknown[][]) : []; };
      const d = { entregadas: await hoja(/^hs\s*entregadas$/i), contratadas: await hoja(/^hs\s*contratadas$/i), capacidad: await hoja(/^capacity$/i) };
      if (!d.entregadas.length && !d.contratadas.length && !d.capacidad.length) return setError('No encontré las hojas "Hs entregadas", "Hs Contratadas" ni "Capacity".');
      setDatos(d);
    } catch {
      setError('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).');
    }
  };
  return (
    <div className="space-y-4 text-sm">
      <p className="text-texto-suave">Elegí el Excel de reporte de proyectos. Se leen las hojas Hs entregadas, Hs Contratadas y Capacity. Cada recurso se busca entre los legajos de RRHH; los que no aparecen se informan al final. Se puede importar las veces que haga falta.</p>
      <input type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {m.data ? (
        <Aviso tipo={m.data.sinLegajo.length ? 'atencion' : 'ok'}>
          Listo: {m.data.proyectosNuevos} proyectos nuevos, {m.data.horas} cargas de horas, {m.data.contratadas} meses de contrato y {m.data.capacidad} de capacidad.
          {m.data.sinLegajo.length > 0 && <> No encontré legajo para: <b>{m.data.sinLegajo.join(', ')}</b>. Dalos de alta en RRHH (o corregí el nombre) y volvé a importar.</>}
        </Aviso>
      ) : (
        datos && <div className="flex items-center justify-between"><p>{datos.entregadas.length} filas de horas, {datos.contratadas.length} de contrato y {datos.capacidad.length} de capacidad.</p><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar</Boton></div>
      )}
    </div>
  );
}

export function CargaHoras() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState(mesActual());
  const t = useQuery({ queryKey: ['proy-tablero', sociedad?.id, periodo], queryFn: () => api<Tablero>(`/proyectos/tablero?periodo=${periodo}`) });
  const emps = useQuery({ queryKey: ['rrhh-empleados', sociedad?.id], queryFn: () => api<{ id: string; nombre: string; activo: boolean }[]>('/rrhh/empleados') });
  const lista = useQuery({ queryKey: ['proy-lista', sociedad?.id], queryFn: () => api<{ id: string; codigo: string; activo: boolean }[]>('/proyectos') });
  const guardar = useMutation({ mutationFn: (x: { empleadoId: string; proyectoId: string; horas: number }) => api('/proyectos/horas', { metodo: 'PUT', cuerpo: { ...x, periodo } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['proy-tablero'] }) });
  const [extra, setExtra] = useState<string[]>([]);
  const activos = (lista.data ?? []).filter((p) => p.activo);
  const conHoras = new Set((t.data?.proyectos ?? []).filter((p) => p.entregadas > 0).map((p) => p.id));
  const cols = activos.filter((p) => conHoras.has(p.id) || extra.includes(p.id));
  const valor = (e: string, p: string) => t.data?.personas.find((x) => x.id === e)?.proyectos.find((x) => x.proyectoId === p)?.horas ?? '';
  const editable = puede('proyectos:editar');
  return (
    <>
      <Encabezado titulo="Carga de horas" descripcion="Horas de cada persona en cada proyecto en el mes. Se guarda al salir de la celda; 0 o vacío borra." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-48"><Campo etiqueta="Mes"><Entrada type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} /></Campo></div>
        {editable && <div className="w-72"><Campo etiqueta="Agregar columna de proyecto"><Selector value="" onChange={(e) => e.target.value && setExtra([...extra, e.target.value])}><option value="">Elegí un proyecto</option>{activos.filter((p) => !cols.includes(p)).map((p) => <option key={p.id} value={p.id}>{p.codigo}</option>)}</Selector></Campo></div>}
      </div>
      {guardar.isError && <div className="mb-3"><Aviso tipo="error">{mensajeDeError(guardar.error)}</Aviso></div>}
      <div className="overflow-x-auto rounded border border-linea bg-white">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-linea bg-superficie/60 text-texto-suave"><th className="sticky left-0 bg-superficie px-3 py-2 text-left font-medium">Persona</th>{cols.map((p) => <th key={p.id} className="min-w-[7rem] px-2 py-2 text-right text-xs font-medium">{p.codigo}</th>)}<th className="px-3 py-2 text-right font-medium">Total</th></tr></thead>
          <tbody>
            {(emps.data ?? []).filter((e) => e.activo).map((e) => {
              const total = t.data?.personas.find((x) => x.id === e.id)?.entregadas ?? 0;
              return (
                <tr key={e.id} className="border-b border-linea last:border-0">
                  <th scope="row" className="sticky left-0 bg-white px-3 py-1 text-left font-normal">{e.nombre}</th>
                  {cols.map((p) => (
                    <td key={p.id + periodo} className="px-1 py-1">
                      <Entrada key={`${e.id}${p.id}${periodo}${valor(e.id, p.id)}`} className="text-right" inputMode="decimal" disabled={!editable} defaultValue={valor(e.id, p.id)} aria-label={`Horas de ${e.nombre} en ${p.codigo}`} onBlur={(ev) => { const h = Number(ev.target.value.replace(',', '.')) || 0; if (h !== Number(valor(e.id, p.id) || 0)) guardar.mutate({ empleadoId: e.id, proyectoId: p.id, horas: h }); }} />
                    </td>
                  ))}
                  <td className="px-3 py-1 text-right font-medium tabular-nums">{total ? numero(total, 0) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface Margen { id: string; codigo: string; cliente: string | null; servicioVinculado: boolean; horas: number; ingresos: number; costo: number; margen: number; margenPorcentaje: number | null; horasSinCosto: number }

export function MargenReal() {
  const { puede, sociedad } = useSesion();
  const anio = new Date().getFullYear();
  const [r, setR] = useState({ desde: `${anio}-01`, hasta: mesActual() });
  const q = useQuery({ queryKey: ['proy-margen', sociedad?.id, r], enabled: puede('rrhh:ver_sueldos'), queryFn: () => api<Margen[]>(`/proyectos/margen?desde=${r.desde}&hasta=${r.hasta}`) });
  if (!puede('rrhh:ver_sueldos')) return <Aviso tipo="info">El margen real usa el costo de cada persona, así que solo lo ve quien tiene permiso para ver sueldos.</Aviso>;
  const t = (k: 'ingresos' | 'costo' | 'margen') => (q.data ?? []).reduce((a, x) => a + x[k], 0);
  return (
    <>
      <Encabezado titulo="Margen real por proyecto" descripcion="Lo facturado del servicio vinculado (sin IVA, en pesos) menos las horas de cada persona por su costo hora teórico del mes." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="month" value={r.desde} onChange={(e) => e.target.value && setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="month" value={r.hasta} onChange={(e) => e.target.value && setR({ ...r, hasta: e.target.value })} /></Campo>
        <p className="ml-auto text-sm tabular-nums">Ingresos $ {numero(t('ingresos'), 0)} · Costo $ {numero(t('costo'), 0)} · <b>Margen $ {numero(t('margen'), 0)}</b></p>
      </div>
      {(q.data ?? []).some((x) => !x.servicioVinculado) && <div className="mb-4"><Aviso tipo="info">Los proyectos sin servicio vinculado muestran ingresos en cero: vinculalos en la pestaña Proyectos.</Aviso></div>}
      <Tabla filas={q.data ?? []} clave={(x) => x.id} vacio="Sin proyectos de clientes." columnas={[
        { titulo: 'Proyecto', celda: (x) => <><span className="font-medium">{x.codigo}</span>{!x.servicioVinculado && <span className="block text-xs text-atencion">Sin servicio vinculado</span>}</> },
        { titulo: 'Horas', numerica: true, celda: (x) => numero(x.horas, 0) },
        { titulo: 'Ingresos', numerica: true, celda: (x) => numero(x.ingresos, 0) },
        { titulo: 'Costo', numerica: true, celda: (x) => <>{numero(x.costo, 0)}{x.horasSinCosto > 0 && <span className="block text-xs text-atencion">{numero(x.horasSinCosto, 0)} h sin sueldo cargado</span>}</> },
        { titulo: 'Margen', numerica: true, celda: (x) => <span className={x.margen < 0 ? 'text-negativo' : ''}>{numero(x.margen, 0)}</span> },
        { titulo: '%', numerica: true, celda: (x) => (x.margenPorcentaje !== null ? porcentaje(x.margenPorcentaje, 0) : '') },
      ]} />
    </>
  );
}

interface ProyectoL { id: string; codigo: string; tipo: string; clienteId: string | null; cliente: string | null; servicioId: string | null; unidadNegocioId: string | null; detalle: string | null; modalidad: string | null; horasMensuales: string | null; inicio: string | null; fin: string | null; activo: boolean }

export function ListaProyectos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['proy-lista', sociedad?.id], queryFn: () => api<ProyectoL[]>('/proyectos') });
  const [editar, setEditar] = useState<ProyectoL | 'nuevo' | null>(null);
  return (
    <>
      <Encabezado titulo="Proyectos" descripcion="Cada contrato o frente de trabajo, su cliente, unidad de negocio, horas mensuales contratadas y el servicio de facturación que le corresponde." acciones={puede('proyectos:editar') && <Boton onClick={() => setEditar('nuevo')}>Nuevo proyecto</Boton>} />
      <Tabla filas={q.data ?? []} clave={(p) => p.id} alClicFila={puede('proyectos:editar') ? setEditar : undefined} vacio="No hay proyectos." columnas={[
        { titulo: 'Proyecto', celda: (p) => <><span className="font-medium">{p.codigo}</span>{!p.activo && <Insignia>Inactivo</Insignia>}</> },
        { titulo: 'Tipo', celda: (p) => ({ cliente: 'Cliente', id: 'I+D', estructura: 'Estructura' })[p.tipo] ?? p.tipo },
        { titulo: 'Cliente', celda: (p) => p.cliente ?? '' },
        { titulo: 'Horas/mes', numerica: true, celda: (p) => (p.horasMensuales ? numero(p.horasMensuales, 0) : '') },
        { titulo: 'Facturación', celda: (p) => (p.servicioId ? <Insignia tono="positivo">Vinculado</Insignia> : p.tipo === 'cliente' ? <span className="text-xs text-atencion">Sin vincular</span> : '') },
      ]} />
      <Dialogo abierto={!!editar} titulo={editar === 'nuevo' ? 'Nuevo proyecto' : editar ? editar.codigo : ''} alCerrar={() => setEditar(null)} ancho="max-w-2xl">
        {editar && <FormProyecto proyecto={editar === 'nuevo' ? null : editar} alListo={() => { qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('proy') }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormProyecto({ proyecto, alListo }: { proyecto: ProyectoL | null; alListo: () => void }) {
  const { puede, sociedad } = useSesion();
  const clientes = useQuery({ queryKey: ['ventas-clientes', sociedad?.id], enabled: puede('ventas:ver'), queryFn: () => api<{ id: string; nombre: string }[]>('/ventas/clientes') });
  const servicios = useQuery({ queryKey: ['ventas-servicios', sociedad?.id], enabled: puede('ventas:ver'), queryFn: () => api<{ id: string; clienteId: string; descripcion: string }[]>('/ventas/servicios') });
  const unidades = useQuery({ queryKey: ['proy-unidades'], queryFn: () => api<{ id: string; nombre: string }[]>('/proyectos/unidades') });
  const [d, setD] = useState({ codigo: proyecto?.codigo ?? '', tipo: proyecto?.tipo ?? 'cliente', clienteId: proyecto?.clienteId ?? '', servicioId: proyecto?.servicioId ?? '', unidadNegocioId: proyecto?.unidadNegocioId ?? '', detalle: proyecto?.detalle ?? '', modalidad: proyecto?.modalidad ?? 'Delivery continuo', horasMensuales: proyecto?.horasMensuales ?? '', inicio: proyecto?.inicio ?? '', fin: proyecto?.fin ?? '', activo: proyecto?.activo ?? true });
  const set = (k: keyof typeof d) => ({ value: String(d[k]), onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const m = useMutation({
    mutationFn: () => api(proyecto ? `/proyectos/${proyecto.id}` : '/proyectos', { metodo: proyecto ? 'PATCH' : 'POST', cuerpo: { ...d, clienteId: d.clienteId || null, servicioId: d.servicioId || null, unidadNegocioId: d.unidadNegocioId || null, horasMensuales: d.horasMensuales === '' ? null : Number(d.horasMensuales), inicio: d.inicio || null, fin: d.fin || null } }),
    onSuccess: alListo,
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Campo etiqueta="Código" ayuda="Ej. Claro - DA - SmartWifi"><Entrada {...set('codigo')} required /></Campo></div>
        <Campo etiqueta="Tipo"><Selector {...set('tipo')}><option value="cliente">Cliente</option><option value="id">Investigación y desarrollo</option><option value="estructura">Estructura</option></Selector></Campo>
        <Campo etiqueta="Unidad de negocio"><Selector {...set('unidadNegocioId')}><option value="">—</option>{unidades.data?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Selector></Campo>
        {d.tipo === 'cliente' && (
          <>
            <Campo etiqueta="Cliente"><Selector {...set('clienteId')}><option value="">—</option>{clientes.data?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
            <Campo etiqueta="Servicio que se factura" ayuda="Para el margen real"><Selector {...set('servicioId')}><option value="">—</option>{servicios.data?.filter((s) => !d.clienteId || s.clienteId === d.clienteId).map((s) => <option key={s.id} value={s.id}>{s.descripcion}</option>)}</Selector></Campo>
            <Campo etiqueta="Horas contratadas por mes"><Entrada inputMode="decimal" {...set('horasMensuales')} /></Campo>
            <Campo etiqueta="Modalidad"><Selector {...set('modalidad')}><option>Delivery continuo</option><option>Proyecto cerrado</option><option>Bolsa de horas</option></Selector></Campo>
          </>
        )}
        <Campo etiqueta="Inicio"><Entrada type="date" {...set('inicio')} /></Campo>
        <Campo etiqueta="Fin"><Entrada type="date" {...set('fin')} /></Campo>
      </div>
      {proyecto && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Proyecto activo</label>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{proyecto ? 'Guardar' : 'Crear proyecto'}</Boton></div>
    </form>
  );
}
