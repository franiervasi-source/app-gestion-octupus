import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { mensajeDeError } from '../componentes/ui';
import { api } from '../lib/api';
import { APLICACIONES, GRUPOS, ICONOS, type Aplicacion } from '../lib/aplicaciones';
import { fecha, fechaHora, hoyIso, numero } from '../lib/formato';
import { useSesion } from '../lib/sesion';

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const FAVORITAS = 8;
type Prioridad = 'alta' | 'media' | 'baja';
interface Pendiente { id: string; texto: string; prioridad: Prioridad; vence: string | null; hecho: boolean }
interface Actividad { fecha: string; texto: string; detalle: string; ruta: string }
const PRIORIDADES: Record<Prioridad, { nombre: string; clase: string }> = {
  alta: { nombre: 'Alta', clase: 'bg-negativo-fondo text-negativo' },
  media: { nombre: 'Media', clase: 'bg-atencion-fondo text-atencion' },
  baja: { nombre: 'Baja', clase: 'bg-superficie text-texto-suave' },
};

/**
 * Inicio de cada usuario: sus módulos (los que puede ver o, si ve todos, los que más usa),
 * sus pendientes con prioridad y lo último que hizo.
 */
export function Inicio() {
  const { yo, sociedad, puede } = useSesion();
  const [busqueda, setBusqueda] = useState('');
  const [todos, setTodos] = useState(false);
  const uso = useQuery({ queryKey: ['inicio-uso'], queryFn: () => api<{ aplicacion: string; visitas: number }[]>('/inicio/uso') });
  const visibles = APLICACIONES.filter((a) => puede(a.permiso));
  const veTodo = visibles.length === APLICACIONES.length;
  const q = normalizar(busqueda.trim());
  const mias = useMemo(() => {
    if (!veTodo) return visibles;
    const visitas = new Map((uso.data ?? []).map((u) => [u.aplicacion, u.visitas]));
    // Las más usadas primero; las que nunca abrió quedan en el orden del catálogo
    return [...visibles].sort((a, b) => (visitas.get(b.id) ?? 0) - (visitas.get(a.id) ?? 0)).slice(0, FAVORITAS);
  }, [veTodo, visibles, uso.data]);
  const hoy = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm first-letter:uppercase text-texto-suave">{hoy}</p>
          <h1 className="text-[30px]">Hola, {yo.nombre.split(' ')[0]}</h1>
          <p className="mt-1 text-texto-suave">{sociedad ? `Trabajando en ${sociedad.razonSocial}.` : 'Viendo todas las sociedades juntas.'}</p>
        </div>
        <div className="w-full sm:w-80">
          <label htmlFor="buscar-app" className="sr-only">Buscar una pantalla</label>
          <input id="buscar-app" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar: facturas, usuarios, caja…" className="h-10 w-full rounded-md border border-linea bg-white px-3 text-sm focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15" />
        </div>
      </div>

      {q || todos ? (
        <TodasLasPantallas apps={q ? visibles.filter((a) => normalizar(`${a.nombre} ${a.descripcion} ${a.grupo}`).includes(q)) : visibles} busqueda={busqueda} alVolver={todos && !q ? () => setTodos(false) : undefined} />
      ) : (
        <>
          <section aria-labelledby="mis-modulos" className="mb-8">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 id="mis-modulos">{veTodo ? 'Los que más usás' : 'Tus módulos'}</h2>
              {veTodo && <button type="button" onClick={() => setTodos(true)} className="text-sm font-medium text-tinta hover:underline">Ver todos los módulos</button>}
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {mias.map((a) => (
                <li key={a.id}>
                  <Link to={a.ruta} className="group flex h-full items-start gap-3 rounded-lg border border-linea bg-white p-4 shadow-[0_1px_2px_rgba(2,30,49,0.05)] transition-colors hover:border-tinta">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-tinta-50 text-tinta"><span className="h-5 w-5">{ICONOS[a.icono]}</span></span>
                    <span className="min-w-0">
                      <span className="block font-semibold leading-snug">{a.nombre}</span>
                      <span className="block text-[13px] leading-snug text-texto-suave">{a.descripcion}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3"><Pendientes /></div>
            <div className="lg:col-span-2"><UltimoQueHiciste /></div>
          </div>
        </>
      )}
    </>
  );
}

/** El catálogo completo agrupado, como el inicio anterior, con los datos vivos en los mosaicos. */
function TodasLasPantallas({ apps, busqueda, alVolver }: { apps: Aplicacion[]; busqueda: string; alVolver?: () => void }) {
  const { modulos } = useSesion();
  const estadoModulo = new Map(modulos.map((m) => [m.codigo, m.estado]));
  return (
    <>
      {alVolver && <button type="button" onClick={alVolver} className="mb-5 text-sm font-medium text-tinta hover:underline">‹ Volver al inicio</button>}
      {GRUPOS.map((g) => {
        const del = apps.filter((a) => a.grupo === g);
        if (!del.length) return null;
        return (
          <section key={g} className="mb-9" aria-labelledby={`grupo-${g}`}>
            <h2 id={`grupo-${g}`} className="mb-3 text-[15px]">{g}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
              {del.map((a) => (
                <li key={a.id}><Mosaico app={a} enConstruccion={estadoModulo.get(a.modulo) === 'en_construccion'} /></li>
              ))}
            </ul>
          </section>
        );
      })}
      {busqueda && !apps.length && <p className="text-texto-suave">Ninguna pantalla coincide con “{busqueda}”.</p>}
    </>
  );
}

function Pendientes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['inicio-pendientes'], queryFn: () => api<Pendiente[]>('/inicio/pendientes') });
  const [d, setD] = useState({ texto: '', prioridad: 'media' as Prioridad, vence: '' });
  const [verHechos, setVerHechos] = useState(false);
  const refrescar = () => qc.invalidateQueries({ queryKey: ['inicio-pendientes'] });
  const crear = useMutation({ mutationFn: () => api('/inicio/pendientes', { cuerpo: { ...d, vence: d.vence || null } }), onSuccess: () => { setD({ texto: '', prioridad: d.prioridad, vence: '' }); refrescar(); } });
  const cambiar = useMutation({ mutationFn: ({ id, ...c }: { id: string } & Partial<Pendiente>) => api(`/inicio/pendientes/${id}`, { metodo: 'PATCH', cuerpo: c }), onSuccess: refrescar });
  const borrar = useMutation({ mutationFn: (id: string) => api(`/inicio/pendientes/${id}`, { metodo: 'DELETE' }), onSuccess: refrescar });
  const abiertos = (q.data ?? []).filter((p) => !p.hecho);
  const hechos = (q.data ?? []).filter((p) => p.hecho);
  const hoy = hoyIso();
  const fila = (p: Pendiente) => (
    <li key={p.id} className="flex items-center gap-3 border-b border-linea py-2.5 last:border-0">
      <input type="checkbox" checked={p.hecho} onChange={(e) => cambiar.mutate({ id: p.id, hecho: e.target.checked })} aria-label={`Marcar “${p.texto}” como ${p.hecho ? 'pendiente' : 'hecho'}`} className="h-[18px] w-[18px] shrink-0 accent-tinta" />
      <span className={`min-w-0 flex-1 text-sm ${p.hecho ? 'text-texto-suave line-through' : ''}`}>
        {p.texto}
        {p.vence && <span className={`ml-2 text-xs ${!p.hecho && p.vence < hoy ? 'font-semibold text-negativo' : 'text-texto-suave'}`}>{p.vence < hoy && !p.hecho ? 'venció' : 'vence'} {fecha(p.vence)}</span>}
      </span>
      {!p.hecho && (
        <select value={p.prioridad} onChange={(e) => cambiar.mutate({ id: p.id, prioridad: e.target.value as Prioridad })} aria-label="Prioridad" className={`h-7 rounded border-0 px-2 text-xs font-semibold ${PRIORIDADES[p.prioridad].clase}`}>
          {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
        </select>
      )}
      <button type="button" onClick={() => borrar.mutate(p.id)} aria-label={`Borrar “${p.texto}”`} className="grid h-7 w-7 place-items-center rounded text-texto-suave hover:bg-negativo-fondo hover:text-negativo">×</button>
    </li>
  );
  return (
    <section aria-labelledby="pendientes" className="rounded-lg border border-linea bg-white p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="pendientes">Pendientes</h2>
        <span className="text-sm text-texto-suave">{abiertos.length ? `${abiertos.length} por hacer` : ''}</span>
      </div>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (d.texto.trim().length >= 2) crear.mutate(); }} className="mb-3 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="nuevo-pendiente">Qué tenés que hacer</label>
        <input id="nuevo-pendiente" value={d.texto} onChange={(e) => setD({ ...d, texto: e.target.value })} placeholder="Anotá algo que tenés que hacer" className="h-10 min-w-0 flex-[1_1_220px] rounded-md border border-linea px-3 text-sm focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15" />
        <select value={d.prioridad} onChange={(e) => setD({ ...d, prioridad: e.target.value as Prioridad })} aria-label="Prioridad" className="h-10 rounded-md border border-linea px-2 text-sm">
          <option value="alta">Prioridad alta</option><option value="media">Prioridad media</option><option value="baja">Prioridad baja</option>
        </select>
        <input type="date" value={d.vence} onChange={(e) => setD({ ...d, vence: e.target.value })} aria-label="Para cuándo (opcional)" className="h-10 rounded-md border border-linea px-2 text-sm" />
        <button type="submit" disabled={crear.isPending || d.texto.trim().length < 2} className="h-10 rounded-md bg-tinta px-4 text-sm font-medium text-white hover:bg-tinta-700 disabled:opacity-50">Agregar</button>
      </form>
      {crear.isError && <p role="alert" className="mb-2 text-sm text-negativo">{mensajeDeError(crear.error)}</p>}
      {abiertos.length ? <ul>{abiertos.map(fila)}</ul> : <p className="py-4 text-sm text-texto-suave">{q.isLoading ? 'Cargando…' : 'No tenés pendientes. Anotá lo que tengas que hacer y marcale la prioridad.'}</p>}
      {hechos.length > 0 && (
        <>
          <button type="button" onClick={() => setVerHechos(!verHechos)} className="mt-3 text-sm text-tinta hover:underline">{verHechos ? 'Ocultar' : 'Ver'} los hechos ({hechos.length})</button>
          {verHechos && <ul className="mt-1">{hechos.map(fila)}</ul>}
        </>
      )}
    </section>
  );
}

function UltimoQueHiciste() {
  const q = useQuery({ queryKey: ['inicio-actividad'], queryFn: () => api<Actividad[]>('/inicio/actividad') });
  return (
    <section aria-labelledby="actividad" className="rounded-lg border border-linea bg-white p-5">
      <h2 id="actividad" className="mb-3">Lo último que hiciste</h2>
      {q.data?.length ? (
        <ul>
          {q.data.map((x, i) => (
            <li key={i} className="border-b border-linea last:border-0">
              <Link to={x.ruta} className="flex items-start justify-between gap-3 py-2.5 hover:text-tinta">
                <span className="min-w-0 text-sm">
                  <span className="font-medium">{x.texto}</span>
                  {x.detalle && <span className="block truncate text-[13px] text-texto-suave">{x.detalle}</span>}
                </span>
                <span className="shrink-0 text-xs text-texto-suave">{fechaHora(x.fecha)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-sm text-texto-suave">{q.isLoading ? 'Cargando…' : 'Todavía no hiciste cambios. Acá vas a ver lo último que cargaste o modificaste.'}</p>
      )}
    </section>
  );
}

function Mosaico({ app, enConstruccion }: { app: Aplicacion; enConstruccion: boolean }) {
  return (
    <Link to={app.ruta} className={`group flex h-44 w-full flex-col rounded-md border bg-white p-4 transition-colors hover:border-tinta focus-visible:border-tinta sm:w-44 ${enConstruccion ? 'border-linea' : 'border-linea shadow-[0_1px_2px_rgba(24,32,43,0.06)]'}`}>
      <span className="text-[15px] font-semibold leading-snug">{app.nombre}</span>
      <span className="mt-1 text-[13px] leading-snug text-texto-suave">{app.descripcion}</span>
      <span className="mt-auto flex items-end justify-between gap-2">
        <span className={`h-7 w-7 ${enConstruccion ? 'text-texto-suave/60' : 'text-tinta'}`}>{ICONOS[app.icono]}</span>
        {enConstruccion ? <span className="text-xs text-texto-suave">En construcción</span> : <Indicador id={app.id} />}
      </span>
    </Link>
  );
}

/** Dato vivo en el mosaico, como los KPI de los mosaicos de SAP. */
function Indicador({ id }: { id: string }) {
  const hoy = hoyIso();
  const tc = useQuery({ queryKey: ['tc-vigente', hoy], queryFn: () => api<{ valor: string; fecha: string } | null>(`/tipo-cambio/vigente?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR&fecha=${hoy}`), enabled: id === 'tipo-cambio' });
  const usuarios = useQuery({ queryKey: ['usuarios'], queryFn: () => api<{ activo: boolean }[]>('/usuarios'), enabled: id === 'usuarios' });
  if (id === 'tipo-cambio' && tc.data) return <Kpi valor={numero(tc.data.valor, 0)} detalle={`BNA ${fecha(tc.data.fecha).slice(0, 5)}`} />;
  if (id === 'usuarios' && usuarios.data) return <Kpi valor={String(usuarios.data.filter((u) => u.activo).length)} detalle="activos" />;
  return null;
}

function Kpi({ valor, detalle }: { valor: string; detalle: string }) {
  return (
    <span className="text-right leading-none">
      <span className="block text-[26px] font-semibold tabular-nums text-tinta">{valor}</span>
      <span className="text-xs text-texto-suave">{detalle}</span>
    </span>
  );
}
