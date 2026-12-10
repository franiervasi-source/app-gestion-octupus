import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { CuentaTesoreria } from '../../lib/caja';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

type Estado = 'en_cartera' | 'depositado' | 'acreditado' | 'rechazado' | 'endosado' | 'emitido' | 'debitado' | 'anulado';
type Accion = 'depositar' | 'acreditar' | 'rechazar' | 'endosar' | 'debitar' | 'anular';
interface Cheque { id: string; tipo: 'recibido' | 'emitido'; formato: string; numero: string; banco: string | null; librador: string | null; cuitLibrador: string | null; beneficiario: string | null; importe: string; fechaEmision: string; fechaPago: string; estado: Estado; cuentaTesoreriaId: string | null; fechaDeposito: string | null; endosadoA: string | null; nota: string | null }

const ESTADO: Record<Estado, { t: string; tono: 'neutro' | 'positivo' | 'negativo' | 'atencion' | 'tinta' }> = {
  en_cartera: { t: 'En cartera', tono: 'tinta' }, depositado: { t: 'Depositado', tono: 'atencion' }, acreditado: { t: 'Acreditado', tono: 'positivo' }, rechazado: { t: 'Rechazado', tono: 'negativo' },
  endosado: { t: 'Endosado', tono: 'neutro' }, emitido: { t: 'Emitido', tono: 'tinta' }, debitado: { t: 'Debitado', tono: 'positivo' }, anulado: { t: 'Anulado', tono: 'neutro' },
};
const ACCIONES: Record<string, Accion[]> = { 'recibido:en_cartera': ['depositar', 'endosar', 'rechazar'], 'recibido:depositado': ['acreditar', 'rechazar'], 'recibido:acreditado': ['rechazar'], 'emitido:emitido': ['debitar', 'anular'] };
const NOMBRE: Record<Accion, string> = { depositar: 'Depositar', acreditar: 'Marcar acreditado', rechazar: 'Marcar rechazado', endosar: 'Endosar', debitar: 'Marcar debitado', anular: 'Anular' };
const enDias = (iso: string) => Math.round((new Date(`${iso}T12:00:00Z`).getTime() - new Date(`${hoyIso()}T12:00:00Z`).getTime()) / 864e5);

/** Cheques recibidos y emitidos (físicos y e-cheq): cartera, depósitos, vencimientos. */
export function Cheques() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['caja-cheques', sociedad?.id], queryFn: () => api<Cheque[]>('/caja/cheques') });
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const [f, setF] = useState({ tipo: 'recibido', estado: 'pendientes' });
  const [nuevo, setNuevo] = useState(false);
  const [accion, setAccion] = useState<{ cheque: Cheque; accion: Accion } | null>(null);
  const editable = puede('caja:editar');
  const refrescar = () => { qc.invalidateQueries({ predicate: (x) => ['caja-cheques', 'caja-cuentas', 'caja-movs', 'caja-pendientes'].includes(String(x.queryKey[0])) }); setAccion(null); setNuevo(false); };
  const pendiente = (c: Cheque) => ['en_cartera', 'depositado', 'emitido'].includes(c.estado);
  const filas = useMemo(() => (q.data ?? []).filter((c) => c.tipo === f.tipo && (f.estado === 'todos' || (f.estado === 'pendientes' ? pendiente(c) : c.estado === f.estado))), [q.data, f]);
  const cartera = (q.data ?? []).filter((c) => c.tipo === 'recibido' && c.estado === 'en_cartera');
  const depositados = (q.data ?? []).filter((c) => c.tipo === 'recibido' && c.estado === 'depositado');
  const emitidos = (q.data ?? []).filter((c) => c.tipo === 'emitido' && c.estado === 'emitido');
  const suma = (cs: Cheque[]) => cs.reduce((a, c) => a + Number(c.importe), 0);
  const proximos = (q.data ?? []).filter((c) => pendiente(c) && enDias(c.fechaPago) <= 7);
  const cuentaDe = new Map((cuentas.data ?? []).map((c) => [c.id, c.nombre]));
  return (
    <>
      <Encabezado titulo="Cheques" descripcion="Recibidos de clientes y emitidos a proveedores. Al acreditarse o debitarse, el movimiento entra solo en el banco." acciones={editable && <Boton onClick={() => setNuevo(true)}>Cargar cheque</Boton>} />
      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['En cartera', cartera], ['Depositados, a acreditar', depositados], ['Emitidos, a debitar', emitidos]].map(([t, cs]) => (
          <div key={t as string} className="rounded-lg border border-linea bg-white px-4 py-3"><dt className="text-xs text-texto-suave">{t as string}</dt><dd className="text-xl font-semibold tabular-nums">$ {numero(suma(cs as Cheque[]), 0)}</dd><dd className="text-xs text-texto-suave">{(cs as Cheque[]).length === 1 ? '1 cheque' : `${(cs as Cheque[]).length} cheques`}</dd></div>
        ))}
        <div className={`rounded-lg border px-4 py-3 ${proximos.length ? 'border-atencion/40 bg-atencion-fondo' : 'border-linea bg-white'}`}><dt className="text-xs text-texto-suave">Vencen en 7 días</dt><dd className="text-xl font-semibold tabular-nums">{proximos.length}</dd><dd className="text-xs text-texto-suave">$ {numero(suma(proximos), 0)}</dd></div>
      </dl>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="flex rounded border border-linea bg-white p-0.5 text-sm" role="group" aria-label="Tipo">
          {(['recibido', 'emitido'] as const).map((t) => <button key={t} type="button" aria-pressed={f.tipo === t} onClick={() => setF({ tipo: t, estado: 'pendientes' })} className={`rounded px-3 py-1.5 ${f.tipo === t ? 'bg-tinta text-white' : 'text-texto-suave'}`}>{t === 'recibido' ? 'Recibidos' : 'Emitidos'}</button>)}
        </div>
        <div className="w-48"><Campo etiqueta="Estado"><Selector value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="pendientes">Pendientes</option><option value="todos">Todos</option>{Object.entries(ESTADO).filter(([k]) => (f.tipo === 'recibido' ? !['emitido', 'debitado', 'anulado'].includes(k) : ['emitido', 'debitado', 'anulado'].includes(k))).map(([k, v]) => <option key={k} value={k}>{v.t}</option>)}</Selector></Campo></div>
      </div>
      <Tabla
        filas={filas}
        clave={(c) => c.id}
        vacio="No hay cheques con estos filtros."
        columnas={[
          { titulo: 'Fecha de pago', celda: (c) => { const d = enDias(c.fechaPago); return <span className={pendiente(c) && d <= 7 ? (d < 0 ? 'font-medium text-negativo' : 'font-medium text-atencion') : ''}>{fecha(c.fechaPago)}{pendiente(c) && d <= 7 && <span className="block text-xs">{d < 0 ? `hace ${-d} días` : d === 0 ? 'hoy' : `en ${d} días`}</span>}</span>; } },
          { titulo: 'Cheque', celda: (c) => <>{c.numero}<span className="block text-xs text-texto-suave">{c.formato === 'echeq' ? 'E-cheq' : 'Físico'} {c.banco}</span></> },
          { titulo: c0(f.tipo), celda: (c) => <>{c.tipo === 'recibido' ? c.librador : c.beneficiario}{c.cuitLibrador && <span className="block text-xs text-texto-suave">{c.cuitLibrador}</span>}</> },
          { titulo: 'Importe', numerica: true, celda: (c) => numero(c.importe) },
          { titulo: 'Estado', celda: (c) => <><Insignia tono={ESTADO[c.estado].tono}>{ESTADO[c.estado].t}</Insignia>{c.cuentaTesoreriaId && <span className="block text-xs text-texto-suave">{cuentaDe.get(c.cuentaTesoreriaId)}</span>}{c.endosadoA && <span className="block text-xs text-texto-suave">a {c.endosadoA}</span>}</> },
          { titulo: '', celda: (c) => editable && <span className="flex flex-wrap gap-3 text-xs">{(ACCIONES[`${c.tipo}:${c.estado}`] ?? []).map((a) => <button key={a} type="button" onClick={() => setAccion({ cheque: c, accion: a })} className={a === 'rechazar' || a === 'anular' ? 'text-negativo hover:underline' : 'font-medium text-tinta hover:underline'}>{NOMBRE[a]}</button>)}</span> },
        ]}
      />
      <Dialogo abierto={nuevo} titulo="Cargar cheque" alCerrar={() => setNuevo(false)} ancho="max-w-2xl"><FormCheque cuentas={cuentas.data ?? []} alListo={refrescar} /></Dialogo>
      <Dialogo abierto={!!accion} titulo={accion ? `${NOMBRE[accion.accion]} · cheque ${accion.cheque.numero}` : ''} alCerrar={() => setAccion(null)}>{accion && <FormAccion {...accion} cuentas={cuentas.data ?? []} alListo={refrescar} />}</Dialogo>
    </>
  );
}
const c0 = (t: string) => (t === 'recibido' ? 'Librador' : 'Beneficiario');

function FormAccion({ cheque, accion, cuentas, alListo }: { cheque: Cheque; accion: Accion; cuentas: CuentaTesoreria[]; alListo: () => void }) {
  const [d, setD] = useState({ fecha: accion === 'depositar' && cheque.fechaPago > hoyIso() ? cheque.fechaPago : hoyIso(), cuentaTesoreriaId: '', endosadoA: '', nota: '' });
  const m = useMutation({ mutationFn: () => api(`/caja/cheques/${cheque.id}/${accion}`, { cuerpo: { fecha: d.fecha, cuentaTesoreriaId: d.cuentaTesoreriaId || null, endosadoA: d.endosadoA || null, nota: d.nota || null } }), onSuccess: alListo });
  const texto: Record<Accion, string> = {
    depositar: 'El cheque pasa a "Depositado". El dinero entra en el banco cuando lo marques acreditado.',
    acreditar: 'Se registra la entrada del dinero en el banco donde se depositó.',
    rechazar: cheque.estado === 'acreditado' ? 'Se revierte el movimiento de entrada en el banco.' : 'El cheque queda rechazado; hay que reclamárselo al cliente.',
    endosar: 'El cheque sale de la cartera porque se le entrega a un tercero.',
    debitar: 'Se registra la salida del dinero del banco contra el que se emitió.',
    anular: 'El cheque emitido queda anulado y no mueve el banco.',
  };
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <p className="text-sm">$ {numero(cheque.importe)} · {cheque.tipo === 'recibido' ? cheque.librador : cheque.beneficiario} · pago {fecha(cheque.fechaPago)}</p>
      <p className="text-sm text-texto-suave">{texto[accion]}</p>
      <Campo etiqueta="Fecha"><Entrada type="date" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} /></Campo>
      {accion === 'depositar' && <Campo etiqueta="Banco donde se deposita"><Selector value={d.cuentaTesoreriaId} onChange={(e) => setD({ ...d, cuentaTesoreriaId: e.target.value })} required><option value="">Elegí el banco</option>{cuentas.filter((c) => c.tipo === 'banco' && c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>}
      {accion === 'endosar' && <Campo etiqueta="Se endosa a"><Entrada value={d.endosadoA} onChange={(e) => setD({ ...d, endosadoA: e.target.value })} required /></Campo>}
      <Campo etiqueta="Nota"><Entrada value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} placeholder={accion === 'rechazar' ? 'Motivo del rechazo' : ''} /></Campo>
      <div className="flex justify-end"><Boton type="submit" variante={accion === 'rechazar' || accion === 'anular' ? 'peligro' : 'principal'} ocupado={m.isPending}>{NOMBRE[accion]}</Boton></div>
    </form>
  );
}

function FormCheque({ cuentas, alListo }: { cuentas: CuentaTesoreria[]; alListo: () => void }) {
  const [d, setD] = useState({ tipo: 'recibido', formato: 'echeq', numero: '', banco: '', librador: '', cuitLibrador: '', beneficiario: '', importe: '', fechaEmision: hoyIso(), fechaPago: hoyIso(), cuentaTesoreriaId: '', nota: '' });
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const m = useMutation({ mutationFn: () => api('/caja/cheques', { cuerpo: { ...d, importe: Number(d.importe.replace(',', '.')), cuentaTesoreriaId: d.cuentaTesoreriaId || null } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Campo etiqueta="Tipo"><Selector {...set('tipo')}><option value="recibido">Recibido</option><option value="emitido">Emitido</option></Selector></Campo>
        <Campo etiqueta="Formato"><Selector {...set('formato')}><option value="echeq">E-cheq</option><option value="fisico">Físico</option></Selector></Campo>
        <Campo etiqueta="Número"><Entrada {...set('numero')} required /></Campo>
        <Campo etiqueta="Importe"><Entrada inputMode="decimal" {...set('importe')} required /></Campo>
        <Campo etiqueta="Fecha de emisión"><Entrada type="date" {...set('fechaEmision')} /></Campo>
        <Campo etiqueta="Fecha de pago"><Entrada type="date" {...set('fechaPago')} /></Campo>
        {d.tipo === 'recibido' ? (
          <>
            <Campo etiqueta="Banco emisor"><Entrada {...set('banco')} /></Campo>
            <Campo etiqueta="CUIT del librador"><Entrada {...set('cuitLibrador')} /></Campo>
            <div className="col-span-2"><Campo etiqueta="Librador (quién lo firma)"><Entrada {...set('librador')} /></Campo></div>
          </>
        ) : (
          <>
            <div className="col-span-2"><Campo etiqueta="Beneficiario"><Entrada {...set('beneficiario')} required /></Campo></div>
            <Campo etiqueta="Contra el banco"><Selector {...set('cuentaTesoreriaId')} required><option value="">Elegí</option>{cuentas.filter((c) => c.tipo === 'banco').map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
          </>
        )}
      </div>
      <Campo etiqueta="Nota"><Entrada {...set('nota')} /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar cheque</Boton></div>
    </form>
  );
}
