import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { ETAPAS, NOMBRE_ETAPA, type Etapa, type Oportunidad, PROBABILIDAD } from '../../lib/comercial';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Cliente } from '../../lib/ventas';

const COLOR: Record<Etapa, string> = { prospecto: 'bg-superficie', calificada: 'bg-tinta-50', propuesta: 'bg-tinta-100', negociacion: 'bg-atencion-fondo', ganada: 'bg-positivo-fondo', perdida: 'bg-negativo-fondo' };

/** Oportunidades por etapa, con totales en cada moneda. */
export function Pipeline() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['comercial-oportunidades', sociedad?.id], queryFn: () => api<Oportunidad[]>('/comercial/oportunidades') });
  const [ver, setVer] = useState<Oportunidad | 'nueva' | null>(null);
  const [verPerdidas, setVerPerdidas] = useState(false);
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('comercial') || String(x.queryKey[0]).startsWith('ventas') });
  const columnas = ETAPAS.filter((e) => verPerdidas || e !== 'perdida');
  const totales = useMemo(() => {
    const t: Record<string, Record<string, { total: number; ponderado: number }>> = {};
    for (const o of q.data ?? []) {
      const x = ((t[o.etapa] ??= {})[o.moneda] ??= { total: 0, ponderado: 0 });
      x.total += Number(o.valorTotal);
      x.ponderado += Number(o.valorTotal) * o.probabilidadEfectiva;
    }
    return t;
  }, [q.data]);
  const abiertas = (q.data ?? []).filter((o) => !['ganada', 'perdida'].includes(o.etapa));
  const ponderadoUsd = abiertas.filter((o) => o.moneda === 'USD').reduce((a, o) => a + Number(o.valorTotal) * o.probabilidadEfectiva, 0);
  return (
    <>
      <Encabezado
        titulo="Pipeline comercial"
        descripcion={`Oportunidades por etapa. ${abiertas.length} abiertas; ponderado por probabilidad: US$ ${numero(ponderadoUsd, 0)}.`}
        acciones={<>
          <label className="flex items-center gap-2 text-sm text-texto-suave"><input type="checkbox" checked={verPerdidas} onChange={(e) => setVerPerdidas(e.target.checked)} /> Ver perdidas</label>
          {puede('comercial:editar') && <Boton onClick={() => setVer('nueva')}>Nueva oportunidad</Boton>}
        </>}
      />
      {q.isError && <Aviso tipo="error">{mensajeDeError(q.error)}</Aviso>}
      <div className="-mx-5 overflow-x-auto px-5 pb-2 lg:mx-0 lg:px-0">
        <div className="grid min-w-[60rem] gap-3" style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr))` }}>
          {columnas.map((e) => {
            const ops = (q.data ?? []).filter((o) => o.etapa === e);
            return (
              <section key={e} aria-label={NOMBRE_ETAPA[e]} className="flex min-h-[12rem] flex-col rounded-lg border border-linea bg-white">
                <header className={`rounded-t-lg px-3 py-2 ${COLOR[e]}`}>
                  <h2 className="flex items-baseline justify-between text-sm font-semibold">{NOMBRE_ETAPA[e]}<span className="text-xs font-normal text-texto-suave">{ops.length} · {Math.round(PROBABILIDAD[e] * 100)} %</span></h2>
                  {Object.entries(totales[e] ?? {}).map(([m, v]) => <p key={m} className="text-xs tabular-nums text-texto-suave">{m} {numero(v.total, 0)}{e !== 'ganada' && e !== 'perdida' && <> · pond. {numero(v.ponderado, 0)}</>}</p>)}
                </header>
                <ul className="flex-1 space-y-2 p-2">
                  {ops.map((o) => (
                    <li key={o.id}>
                      <button type="button" onClick={() => setVer(o)} className="block w-full rounded border border-linea px-2.5 py-2 text-left text-sm hover:border-tinta/50 hover:bg-tinta-50/40">
                        <span className="block font-medium">{o.cliente}</span>
                        <span className="block text-xs text-texto-suave">{o.nombre}</span>
                        <span className="mt-1 flex items-center justify-between text-xs tabular-nums"><span>{o.moneda} {numero(o.valorTotal, 0)}</span>{o.fechaCierre && <span className="text-texto-suave">cierre {fecha(o.fechaCierre)}</span>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <Dialogo abierto={!!ver} titulo={ver === 'nueva' ? 'Nueva oportunidad' : ver ? `${ver.cliente} · ${ver.nombre}` : ''} alCerrar={() => setVer(null)} ancho="max-w-2xl">
        {ver && <FormOportunidad oportunidad={ver === 'nueva' ? null : ver} alListo={() => { refrescar(); setVer(null); }} />}
      </Dialogo>
    </>
  );
}

function FormOportunidad({ oportunidad: o, alListo }: { oportunidad: Oportunidad | null; alListo: () => void }) {
  const { puede, sociedad } = useSesion();
  const navegar = useNavigate();
  const clientes = useQuery({ queryKey: ['ventas-clientes', sociedad?.id], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const unidades = useQuery({ queryKey: ['comercial-unidades'], queryFn: () => api<{ id: string; nombre: string }[]>('/comercial/unidades-negocio') });
  const [d, setD] = useState({
    clienteId: o?.clienteId ?? '', prospecto: o?.prospecto ?? '', nombre: o?.nombre ?? '', unidadNegocioId: o?.unidadNegocioId ?? '', etapa: o?.etapa ?? 'prospecto' as Etapa,
    probabilidad: o?.probabilidad ? String(Number(o.probabilidad) * 100) : '', moneda: o?.moneda ?? 'USD', montoMensual: o?.montoMensual ?? '', meses: String(o?.meses ?? ''), montoUnico: o?.montoUnico ?? '',
    fechaCierre: o?.fechaCierre ?? '', inicioEstimado: o?.inicioEstimado ?? '', referenciaCrm: o?.referenciaCrm ?? '', motivoPerdida: o?.motivoPerdida ?? '', notas: o?.notas ?? '',
  });
  const set = (k: keyof typeof d) => ({ value: String(d[k]), onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  const editable = puede('comercial:editar');
  const m = useMutation({
    mutationFn: () => api(o ? `/comercial/oportunidades/${o.id}` : '/comercial/oportunidades', { metodo: o ? 'PATCH' : 'POST', cuerpo: { ...d, clienteId: d.clienteId || null, prospecto: d.clienteId ? null : d.prospecto || null, unidadNegocioId: d.unidadNegocioId || null, probabilidad: d.probabilidad ? n(d.probabilidad)! / 100 : null, montoMensual: n(d.montoMensual), meses: n(d.meses), montoUnico: n(d.montoUnico), fechaCierre: d.fechaCierre || null, inicioEstimado: d.inicioEstimado || null } }),
    onSuccess: alListo,
  });
  const facturar = useMutation({ mutationFn: () => api<{ clienteNuevo: boolean; cuotasCreadas: number }>(`/comercial/oportunidades/${o!.id}/pasar-a-facturacion`, { cuerpo: {} }) });
  const nuevaPropuesta = useMutation({ mutationFn: () => api<{ id: string }>(`/comercial/oportunidades/${o!.id}/propuestas`, { cuerpo: { moneda: d.moneda, tipoCambio: 1 } }), onSuccess: (p) => navegar(`/comercial/cotizador?propuesta=${p.id}`) });
  const total = (n(d.montoMensual) ?? 0) * (n(d.meses) ?? 1) + (n(d.montoUnico) ?? 0);
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {(m.isError || facturar.isError || nuevaPropuesta.isError) && <Aviso tipo="error">{mensajeDeError(m.error ?? facturar.error ?? nuevaPropuesta.error)}</Aviso>}
      {facturar.data && <Aviso tipo="ok">Listo: se cargaron {facturar.data.cuotasCreadas} cuotas en el plan de facturación{facturar.data.clienteNuevo ? ' y se creó el cliente' : ''}. <Link to="/ventas" className="font-medium underline">Ver el plan</Link></Aviso>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Cliente">
          <Selector {...set('clienteId')} disabled={!editable}>
            <option value="">Todavía no es cliente</option>
            {clientes.data?.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Selector>
        </Campo>
        {!d.clienteId && <Campo etiqueta="Prospecto"><Entrada {...set('prospecto')} placeholder="Nombre de la empresa" disabled={!editable} /></Campo>}
        <div className="sm:col-span-2"><Campo etiqueta="Oportunidad"><Entrada {...set('nombre')} required placeholder="Ej. Automatización de conciliaciones" disabled={!editable} /></Campo></div>
        <Campo etiqueta="Unidad de negocio"><Selector {...set('unidadNegocioId')} disabled={!editable}><option value="">Sin definir</option>{unidades.data?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Selector></Campo>
        <Campo etiqueta="Etapa"><Selector {...set('etapa')} disabled={!editable}>{ETAPAS.map((e) => <option key={e} value={e}>{NOMBRE_ETAPA[e]}</option>)}</Selector></Campo>
        <Campo etiqueta="Probabilidad (%)" ayuda={`Vacío: ${Math.round(PROBABILIDAD[d.etapa] * 100)} % por la etapa`}><Entrada inputMode="decimal" {...set('probabilidad')} disabled={!editable} /></Campo>
        <Campo etiqueta="Moneda"><Selector {...set('moneda')} disabled={!editable}><option>USD</option><option>ARS</option><option>MXN</option></Selector></Campo>
        <Campo etiqueta="Monto mensual"><Entrada inputMode="decimal" {...set('montoMensual')} disabled={!editable} /></Campo>
        <Campo etiqueta="Meses"><Entrada inputMode="numeric" {...set('meses')} disabled={!editable} /></Campo>
        <Campo etiqueta="Monto único" ayuda="Implementación, licencias por única vez"><Entrada inputMode="decimal" {...set('montoUnico')} disabled={!editable} /></Campo>
        <div className="self-end pb-2 text-sm">Valor total <b className="tabular-nums">{d.moneda} {numero(total, 0)}</b></div>
        <Campo etiqueta="Cierre estimado"><Entrada type="date" {...set('fechaCierre')} disabled={!editable} /></Campo>
        <Campo etiqueta="Inicio estimado" ayuda="Primer mes de facturación"><Entrada type="date" {...set('inicioEstimado')} min={hoyIso().slice(0, 8) + '01'} disabled={!editable} /></Campo>
        <Campo etiqueta="Referencia del CRM"><Entrada {...set('referenciaCrm')} disabled={!editable} /></Campo>
        {d.etapa === 'perdida' && <Campo etiqueta="Motivo de la pérdida"><Entrada {...set('motivoPerdida')} required disabled={!editable} /></Campo>}
      </div>
      <Campo etiqueta="Notas"><Entrada {...set('notas')} disabled={!editable} /></Campo>
      {o && (
        <section className="border-t border-linea pt-4">
          <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-medium">Propuestas</h3>{editable && <Boton type="button" variante="secundario" ocupado={nuevaPropuesta.isPending} onClick={() => nuevaPropuesta.mutate()}>{o.propuestas.length ? 'Nueva versión' : 'Armar propuesta'}</Boton>}</div>
          {o.propuestas.length ? (
            <ul className="divide-y divide-linea rounded border border-linea text-sm">
              {o.propuestas.map((p) => <li key={p.id} className="flex items-center justify-between px-3 py-1.5"><span>Versión {p.version} <Insignia tono={p.estado === 'aceptada' ? 'positivo' : p.estado === 'rechazada' ? 'negativo' : p.estado === 'enviada' ? 'tinta' : 'neutro'}>{p.estado}</Insignia></span><Link to={`/comercial/cotizador?propuesta=${p.id}`} className="text-tinta hover:underline">Abrir en el cotizador</Link></li>)}
            </ul>
          ) : <p className="text-sm text-texto-suave">Todavía no tiene propuesta.</p>}
        </section>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {o?.etapa === 'ganada' && puede('comercial:aprobar') && <Boton type="button" variante="secundario" ocupado={facturar.isPending} onClick={() => facturar.mutate()}>Pasar al plan de facturación</Boton>}
        {editable && <Boton type="submit" ocupado={m.isPending}>{o ? 'Guardar' : 'Crear oportunidad'}</Boton>}
      </div>
    </form>
  );
}
