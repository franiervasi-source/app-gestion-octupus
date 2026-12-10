import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Aviso, Boton, Campo, Encabezado, Entrada, Insignia, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { type Eerr, type LineaEditable, lineasParaApi, NOMBRE_TIPO, type Oportunidad, type Perfil, type TipoLinea } from '../../lib/comercial';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { numero, porcentaje } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface PropuestaGuardada {
  propuesta: { id: string; oportunidadId: string; version: number; estado: string; moneda: string; tipoCambio: string; margenObjetivo: string; notas: string | null };
  oportunidad: { id: string; nombre: string; prospecto: string | null };
  lineas: { tipo: TipoLinea; descripcion: string; perfilId: string | null; cantidad: string; horas: string | null; costoUnitario: string | null; precioUnitario: string | null }[];
}
interface Calculo { lineas: { costoUnitario: number | null; costo: string; precio: string; margenPorcentaje: number | null }[]; eerr: Eerr }

const lineaVacia = (tipo: TipoLinea = 'servicios'): LineaEditable => ({ tipo, descripcion: '', perfilId: null, cantidad: '1', horas: tipo === 'servicios' ? '160' : '', costoUnitario: '', precioUnitario: '' });
const negativo = (v: string) => (Number(v) ? String(-Number(v)) : '0');
const usaHoras = (t: TipoLinea) => t === 'servicios' || t === 'managed';

/** Editor de propuestas con el EERR del deal calculado en vivo por el servidor. */
export function Cotizador() {
  const [params, setParams] = useSearchParams();
  const id = params.get('propuesta');
  return id ? <Editor key={id} id={id} alAbrir={(p) => setParams({ propuesta: p })} /> : <Elegir alAbrir={(p) => setParams({ propuesta: p })} />;
}

function Elegir({ alAbrir }: { alAbrir: (id: string) => void }) {
  const { sociedad } = useSesion();
  const q = useQuery({ queryKey: ['comercial-oportunidades', sociedad?.id], queryFn: () => api<Oportunidad[]>('/comercial/oportunidades') });
  const conPropuesta = (q.data ?? []).filter((o) => o.propuestas.length);
  return (
    <>
      <Encabezado titulo="Cotizador" descripcion="Elegí la propuesta a editar. Para armar una nueva, abrí la oportunidad en el pipeline y tocá “Armar propuesta”." />
      {q.isError && <Aviso tipo="error">{mensajeDeError(q.error)}</Aviso>}
      {q.data && !conPropuesta.length && <Aviso>Todavía no hay propuestas.</Aviso>}
      <ul className="divide-y divide-linea rounded border border-linea bg-white text-sm">
        {conPropuesta.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span><b>{o.cliente}</b> · {o.nombre}</span>
            <span className="flex gap-2">{o.propuestas.map((p) => <button key={p.id} type="button" onClick={() => alAbrir(p.id)} className="rounded border border-linea px-2 py-0.5 text-xs hover:border-tinta">v{p.version} · {p.estado}</button>)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Editor({ id, alAbrir }: { id: string; alAbrir: (id: string) => void }) {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['comercial-propuesta', id], queryFn: () => api<PropuestaGuardada>(`/comercial/propuestas/${id}`) });
  const perfiles = useQuery({ queryKey: ['comercial-perfiles', false], queryFn: () => api<Perfil[]>('/comercial/perfiles') });
  const [cab, setCab] = useState({ moneda: 'USD', tipoCambio: '1', margen: '55', impuestos: '0', notas: '' });
  const [lineas, setLineas] = useState<LineaEditable[]>([]);
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    if (!q.data || cargado) return;
    const p = q.data.propuesta;
    setCab({ moneda: p.moneda, tipoCambio: p.tipoCambio.replace(/\.?0+$/, ''), margen: String(Number((Number(p.margenObjetivo) * 100).toFixed(2))), impuestos: '0', notas: p.notas ?? '' });
    const s = (v: string | null) => (v === null ? '' : String(Number(v)));
    setLineas(q.data.lineas.length ? q.data.lineas.map((l) => ({ tipo: l.tipo, descripcion: l.descripcion, perfilId: l.perfilId, cantidad: s(l.cantidad), horas: s(l.horas), costoUnitario: l.perfilId ? '' : s(l.costoUnitario), precioUnitario: s(l.precioUnitario) })) : [lineaVacia()]);
    setCargado(true);
  }, [q.data, cargado]);

  const n = (v: string) => Number(v.replace(',', '.')) || 0;
  const cuerpo = useMemo(() => ({ moneda: cab.moneda, tipoCambio: n(cab.tipoCambio) || 1, margenObjetivo: n(cab.margen) / 100, notas: cab.notas || null, lineas: lineasParaApi(lineas) }), [cab, lineas]);
  const [diferido, setDiferido] = useState(cuerpo);
  useEffect(() => {
    const t = setTimeout(() => setDiferido(cuerpo), 300);
    return () => clearTimeout(t);
  }, [cuerpo]);
  const calculo = useQuery({ queryKey: ['comercial-calcular', diferido, cab.impuestos], queryFn: () => api<Calculo>('/comercial/calcular', { cuerpo: { ...diferido, tasaImpuestos: n(cab.impuestos) / 100 }, silencioso: true }), enabled: cargado, placeholderData: (x) => x });

  const borrador = q.data?.propuesta.estado === 'borrador';
  const editable = borrador && puede('comercial:editar');
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('comercial') });
  const guardar = useMutation({ mutationFn: () => api(`/comercial/propuestas/${id}`, { metodo: 'PUT', cuerpo }), onSuccess: refrescar });
  const estado = useMutation({ mutationFn: (e: 'enviada' | 'aceptada' | 'rechazada') => api(`/comercial/propuestas/${id}/estado`, { cuerpo: { estado: e } }), onSuccess: () => { setCargado(false); refrescar(); } });
  const version = useMutation({ mutationFn: () => api<{ id: string }>(`/comercial/oportunidades/${q.data!.propuesta.oportunidadId}/propuestas`, { cuerpo: { moneda: cab.moneda, tipoCambio: n(cab.tipoCambio) || 1, margenObjetivo: n(cab.margen) / 100 } }), onSuccess: (p) => { refrescar(); alAbrir(p.id); } });

  const cambiar = (i: number, k: keyof LineaEditable, v: string) =>
    setLineas((ls) => ls.map((l, j) => {
      if (j !== i) return l;
      const nueva = { ...l, [k]: v || (k === 'perfilId' ? null : '') } as LineaEditable;
      if (k === 'perfilId' && v && !l.descripcion) nueva.descripcion = perfiles.data?.find((p) => p.id === v)?.nombre ?? '';
      if (k === 'tipo' && !usaHoras(v as TipoLinea)) { nueva.perfilId = null; nueva.horas = ''; }
      return nueva;
    }));
  const e = calculo.data?.eerr;
  const exportar = () => {
    if (!calculo.data) return;
    descargarCsv(`propuesta-${q.data?.oportunidad.nombre ?? 'deal'}-v${q.data?.propuesta.version}.csv`, [
      ['Tipo', 'Descripción', 'Cantidad', 'Horas', 'Costo unitario', 'Costo', 'Precio', 'Margen %'],
      ...lineasParaApi(lineas).map((l, i) => [NOMBRE_TIPO[l.tipo], l.descripcion, csvNumero(l.cantidad), l.horas === null ? '' : csvNumero(l.horas), csvNumero(calculo.data!.lineas[i]?.costoUnitario ?? ''), csvNumero(calculo.data!.lineas[i]?.costo ?? ''), csvNumero(calculo.data!.lineas[i]?.precio ?? ''), csvNumero(((calculo.data!.lineas[i]?.margenPorcentaje ?? 0) * 100).toFixed(1))]),
      [],
      ['Ventas', csvNumero(e!.ventas)], ['Costo directo', csvNumero(e!.costoDirecto)], ['Impuestos', csvNumero(e!.impuestos)], ['Contribución marginal', csvNumero(e!.contribucionMarginal)], ['Comisión de venta', csvNumero(e!.comisionVenta)], ['Resultado', csvNumero(e!.resultado)],
    ]);
  };

  if (q.isError) return <Aviso tipo="error">{mensajeDeError(q.error)}</Aviso>;
  if (!q.data) return <p className="text-sm text-texto-suave">Cargando…</p>;
  const p = q.data.propuesta;
  const err = guardar.error ?? estado.error ?? version.error ?? calculo.error;
  return (
    <>
      <Encabezado
        titulo={`${q.data.oportunidad.nombre} · versión ${p.version}`}
        descripcion={q.data.oportunidad.prospecto ?? undefined}
        acciones={<>
          <Insignia tono={p.estado === 'aceptada' ? 'positivo' : p.estado === 'rechazada' ? 'negativo' : p.estado === 'enviada' ? 'tinta' : 'neutro'}>{p.estado}</Insignia>
          <Boton variante="secundario" onClick={exportar}>Exportar</Boton>
          {puede('comercial:editar') && <Boton variante="secundario" ocupado={version.isPending} onClick={() => version.mutate()}>Nueva versión</Boton>}
          {editable && <Boton ocupado={guardar.isPending} onClick={() => guardar.mutate()}>Guardar</Boton>}
        </>}
      />
      {err && <Aviso tipo="error">{mensajeDeError(err)}</Aviso>}
      {guardar.isSuccess && <Aviso tipo="ok">Propuesta guardada.</Aviso>}
      {!borrador && <Aviso>Esta versión está {p.estado}: lo que cambies acá sirve para simular. Para modificarla, creá una versión nueva.</Aviso>}
      <div className="mb-4 grid gap-3 sm:grid-cols-5">
        <Campo etiqueta="Moneda"><Selector value={cab.moneda} onChange={(ev) => setCab({ ...cab, moneda: ev.target.value })}><option>USD</option><option>ARS</option><option>MXN</option></Selector></Campo>
        <Campo etiqueta="Tipo de cambio" ayuda="Pesos por unidad de la moneda"><Entrada inputMode="decimal" value={cab.tipoCambio} onChange={(ev) => setCab({ ...cab, tipoCambio: ev.target.value })} /></Campo>
        <Campo etiqueta="Margen objetivo (%)" ayuda="Servicios profesionales"><Entrada inputMode="decimal" value={cab.margen} onChange={(ev) => setCab({ ...cab, margen: ev.target.value })} /></Campo>
        <Campo etiqueta="Impuestos locales (%)" ayuda="Ingresos brutos y otros sobre ventas"><Entrada inputMode="decimal" value={cab.impuestos} onChange={(ev) => setCab({ ...cab, impuestos: ev.target.value })} /></Campo>
        <Campo etiqueta="Notas"><Entrada value={cab.notas} onChange={(ev) => setCab({ ...cab, notas: ev.target.value })} /></Campo>
      </div>
      <div className="grid gap-6 2xl:grid-cols-[1fr_20rem]">
        <div className="overflow-x-auto rounded border border-linea bg-white">
          <table className="w-full min-w-[64rem] text-sm">
            <thead><tr className="border-b border-linea text-left text-xs text-texto-suave">
              <th className="px-2 py-2 font-medium">Tipo</th><th className="px-2 py-2 font-medium">Descripción</th><th className="px-2 py-2 font-medium">Perfil</th><th className="px-2 py-2 text-right font-medium">Cant.</th><th className="px-2 py-2 text-right font-medium">Horas</th><th className="px-2 py-2 text-right font-medium">Costo unit.</th><th className="px-2 py-2 text-right font-medium">Precio unit.</th><th className="px-2 py-2 text-right font-medium">Costo</th><th className="px-2 py-2 text-right font-medium">Precio</th><th className="px-2 py-2 text-right font-medium">Margen</th><th />
            </tr></thead>
            <tbody>
              {lineas.map((l, i) => {
                const c = calculo.data?.lineas[lineasParaApi(lineas.slice(0, i + 1)).length - 1];
                const conDesc = !!l.descripcion.trim();
                return (
                  <tr key={i} className="border-b border-linea align-top last:border-0">
                    <td className="px-2 py-1.5"><Selector aria-label="Tipo" className="w-40" value={l.tipo} onChange={(ev) => cambiar(i, 'tipo', ev.target.value)}>{(Object.keys(NOMBRE_TIPO) as TipoLinea[]).map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}</Selector></td>
                    <td className="px-2 py-1.5"><Entrada aria-label="Descripción" className="min-w-[11rem]" value={l.descripcion} onChange={(ev) => cambiar(i, 'descripcion', ev.target.value)} /></td>
                    <td className="px-2 py-1.5">{usaHoras(l.tipo) ? <Selector aria-label="Perfil" className="w-40" value={l.perfilId ?? ''} onChange={(ev) => cambiar(i, 'perfilId', ev.target.value)}><option value="">Costo a mano</option>{perfiles.data?.filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</Selector> : <span className="text-xs text-texto-suave">—</span>}</td>
                    <td className="px-2 py-1.5"><Entrada aria-label="Cantidad" className="w-16 text-right" inputMode="decimal" value={l.cantidad} onChange={(ev) => cambiar(i, 'cantidad', ev.target.value)} /></td>
                    <td className="px-2 py-1.5">{usaHoras(l.tipo) && <Entrada aria-label="Horas" className="w-20 text-right" inputMode="decimal" value={l.horas} onChange={(ev) => cambiar(i, 'horas', ev.target.value)} />}</td>
                    <td className="px-2 py-1.5 text-right">{l.perfilId ? <span className="tabular-nums text-texto-suave">{c?.costoUnitario != null ? numero(c.costoUnitario, 2) : ''}</span> : <Entrada aria-label="Costo unitario" className="w-24 text-right" inputMode="decimal" value={l.costoUnitario} onChange={(ev) => cambiar(i, 'costoUnitario', ev.target.value)} />}</td>
                    <td className="px-2 py-1.5"><Entrada aria-label="Precio unitario" className="w-24 text-right" inputMode="decimal" value={l.precioUnitario} placeholder="por margen" onChange={(ev) => cambiar(i, 'precioUnitario', ev.target.value)} /></td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{conDesc && c ? numero(c.costo, 0) : ''}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{conDesc && c ? numero(c.precio, 0) : ''}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{conDesc && c?.margenPorcentaje != null ? porcentaje(c.margenPorcentaje, 0) : ''}</td>
                    <td className="px-2 py-1.5"><button type="button" aria-label="Quitar línea" className="text-texto-suave hover:text-negativo" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex gap-2 border-t border-linea p-2">
            {(Object.keys(NOMBRE_TIPO) as TipoLinea[]).map((t) => <Boton key={t} variante="secundario" type="button" onClick={() => setLineas((ls) => [...ls, lineaVacia(t)])}>+ {NOMBRE_TIPO[t]}</Boton>)}
          </div>
        </div>
        <aside aria-label="EERR del deal" className="h-fit max-w-md rounded-lg border border-linea bg-white p-4 2xl:max-w-none">
          <h2 className="mb-3 text-sm font-semibold">EERR del deal ({cab.moneda})</h2>
          {e ? (
            <dl className="space-y-1.5 text-sm">
              {(Object.keys(NOMBRE_TIPO) as TipoLinea[]).filter((t) => Number(e.ventasPorTipo[t])).map((t) => <Fila key={t} t={`Ventas · ${NOMBRE_TIPO[t]}`} v={e.ventasPorTipo[t]} suave />)}
              <Fila t="Ventas" v={e.ventas} fuerte />
              <Fila t="Costo directo" v={negativo(e.costoDirecto)} />
              <Fila t="Impuestos locales" v={negativo(e.impuestos)} />
              <Fila t="Contribución marginal" v={e.contribucionMarginal} fuerte />
              <div className="flex justify-between"><dt>Margen</dt><dd className={`tabular-nums font-semibold ${e.margenPorcentaje !== null && e.margenPorcentaje < 0.4 ? 'text-negativo' : 'text-positivo'}`}>{e.margenPorcentaje === null ? '—' : porcentaje(e.margenPorcentaje)}</dd></div>
              <Fila t="Comisión de venta (4 %)" v={negativo(e.comisionVenta)} />
              <Fila t="Resultado" v={e.resultado} fuerte />
            </dl>
          ) : <p className="text-sm text-texto-suave">Calculando…</p>}
          {puede('comercial:editar') && p.estado !== 'aceptada' && p.estado !== 'rechazada' && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-linea pt-3">
              {p.estado === 'borrador' && <Boton variante="secundario" ocupado={estado.isPending} onClick={() => estado.mutate('enviada')}>Marcar enviada</Boton>}
              <Boton variante="secundario" ocupado={estado.isPending} onClick={() => estado.mutate('aceptada')}>Aceptada</Boton>
              <Boton variante="secundario" ocupado={estado.isPending} onClick={() => estado.mutate('rechazada')}>Rechazada</Boton>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function Fila({ t, v, fuerte, suave }: { t: string; v: string; fuerte?: boolean; suave?: boolean }) {
  return <div className={`flex justify-between ${fuerte ? 'border-t border-linea pt-1.5 font-semibold' : ''} ${suave ? 'text-xs text-texto-suave' : ''}`}><dt>{t}</dt><dd className="tabular-nums">{numero(v, 0)}</dd></div>;
}
