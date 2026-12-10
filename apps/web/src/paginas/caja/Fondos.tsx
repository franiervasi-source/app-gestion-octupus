import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { CuentaTesoreria } from '../../lib/caja';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Operacion { id: string; tipo: 'suscripcion' | 'rescate' | 'saldo_inicial'; fecha: string; importe: string; cuotapartes: string; cuentaBancoId: string | null }
interface Fondo { id: string; nombre: string; administradora: string | null; moneda: string; operaciones: Operacion[]; ultimoValor: { fecha: string; valorCuotaparte: string } | null; cuotapartes: string; suscripto: string; rescatado: string; invertidoNeto: string; valorActual: string | null; ganancia: string | null; rendimiento: number | null }

/** Fondos comunes de inversión: tenencia, valor actual y rendimiento. */
export function Fondos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['caja-fondos', sociedad?.id], queryFn: () => api<Fondo[]>('/caja/fondos') });
  const [dialogo, setDialogo] = useState<{ tipo: 'fondo' } | { tipo: 'operacion' | 'valor'; fondo: Fondo } | null>(null);
  const editable = puede('caja:editar');
  const refrescar = () => { qc.invalidateQueries({ predicate: (x) => ['caja-fondos', 'caja-cuentas', 'caja-movs'].includes(String(x.queryKey[0])) }); setDialogo(null); };
  const total = (q.data ?? []).reduce((a, f) => a + Number(f.valorActual ?? f.invertidoNeto), 0);
  const ganancia = (q.data ?? []).reduce((a, f) => a + Number(f.ganancia ?? 0), 0);
  return (
    <>
      <Encabezado titulo="Fondos de inversión" descripcion="Suscripciones, rescates y valor de la cuotaparte de cada fondo. Las suscripciones y rescates mueven el banco y no cuentan como ingreso ni gasto." acciones={editable && <Boton onClick={() => setDialogo({ tipo: 'fondo' })}>Nuevo fondo</Boton>} />
      {!!q.data?.length && (
        <dl className="mb-5 grid grid-cols-2 gap-3 sm:w-1/2">
          <div className="rounded-lg border border-linea bg-white px-4 py-3"><dt className="text-xs text-texto-suave">Valor de los fondos</dt><dd className="text-xl font-semibold tabular-nums">$ {numero(total, 0)}</dd></div>
          <div className="rounded-lg border border-linea bg-white px-4 py-3"><dt className="text-xs text-texto-suave">Ganancia acumulada</dt><dd className={`text-xl font-semibold tabular-nums ${ganancia >= 0 ? 'text-positivo' : 'text-negativo'}`}>$ {numero(ganancia, 0)}</dd></div>
        </dl>
      )}
      {!q.data?.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">No hay fondos cargados.</div>
      ) : (
        <div className="space-y-6">
          {q.data.map((f) => (
            <section key={f.id} className="rounded-lg border border-linea bg-white p-4">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div><h2>{f.nombre}</h2><p className="text-sm text-texto-suave">{f.administradora}</p></div>
                {editable && <div className="flex gap-2"><Boton variante="secundario" onClick={() => setDialogo({ tipo: 'valor', fondo: f })}>Cargar valor cuotaparte</Boton><Boton onClick={() => setDialogo({ tipo: 'operacion', fondo: f })}>Suscribir o rescatar</Boton></div>}
              </div>
              <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-5">
                <div><dt className="text-texto-suave">Cuotapartes</dt><dd className="tabular-nums">{numero(f.cuotapartes, 2)}</dd></div>
                <div><dt className="text-texto-suave">Valor cuotaparte</dt><dd className="tabular-nums">{f.ultimoValor ? <>{numero(f.ultimoValor.valorCuotaparte, 4)} <span className="text-xs text-texto-suave">al {fecha(f.ultimoValor.fecha)}</span></> : '—'}</dd></div>
                <div><dt className="text-texto-suave">Invertido neto</dt><dd className="tabular-nums">$ {numero(f.invertidoNeto, 0)}</dd></div>
                <div><dt className="text-texto-suave">Valor actual</dt><dd className="font-semibold tabular-nums">{f.valorActual ? `$ ${numero(f.valorActual, 0)}` : '—'}</dd></div>
                <div><dt className="text-texto-suave">Rendimiento</dt><dd className={`font-semibold tabular-nums ${Number(f.ganancia) >= 0 ? 'text-positivo' : 'text-negativo'}`}>{f.ganancia ? `$ ${numero(f.ganancia, 0)} (${numero((f.rendimiento ?? 0) * 100, 2)} %)` : '—'}</dd></div>
              </dl>
              <Tabla filas={f.operaciones.slice(0, 8)} clave={(o) => o.id} vacio="Sin operaciones." columnas={[
                { titulo: 'Fecha', celda: (o) => fecha(o.fecha) },
                { titulo: 'Operación', celda: (o) => (o.tipo === 'suscripcion' ? 'Suscripción' : o.tipo === 'saldo_inicial' ? 'Tenencia inicial' : 'Rescate') },
                { titulo: 'Importe', numerica: true, celda: (o) => numero(o.importe) },
                { titulo: 'Cuotapartes', numerica: true, celda: (o) => numero(o.cuotapartes, 2) },
                { titulo: 'Valor cuotaparte', numerica: true, celda: (o) => numero(Number(o.importe) / Number(o.cuotapartes), 4) },
              ]} />
            </section>
          ))}
        </div>
      )}
      <Dialogo abierto={dialogo?.tipo === 'fondo'} titulo="Nuevo fondo" alCerrar={() => setDialogo(null)}><FormFondo alListo={refrescar} /></Dialogo>
      <Dialogo abierto={dialogo?.tipo === 'operacion'} titulo={dialogo && dialogo.tipo !== 'fondo' ? dialogo.fondo.nombre : ''} alCerrar={() => setDialogo(null)}>{dialogo?.tipo === 'operacion' && <FormOperacion fondo={dialogo.fondo} alListo={refrescar} />}</Dialogo>
      <Dialogo abierto={dialogo?.tipo === 'valor'} titulo={dialogo && dialogo.tipo !== 'fondo' ? `Valor de la cuotaparte · ${dialogo.fondo.nombre}` : ''} alCerrar={() => setDialogo(null)}>{dialogo?.tipo === 'valor' && <FormValor fondo={dialogo.fondo} alListo={refrescar} />}</Dialogo>
    </>
  );
}

const n = (v: string) => Number(v.replace(',', '.')) || 0;

function FormFondo({ alListo }: { alListo: () => void }) {
  const [d, setD] = useState({ nombre: '', administradora: '', moneda: 'ARS' });
  const m = useMutation({ mutationFn: () => api('/caja/fondos', { cuerpo: d }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Nombre del fondo" ayuda="Si ya hay una cuenta con este nombre (ej. FIMA), se usa esa"><Entrada value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required autoFocus /></Campo>
      <Campo etiqueta="Administradora"><Entrada value={d.administradora} onChange={(e) => setD({ ...d, administradora: e.target.value })} /></Campo>
      <Campo etiqueta="Moneda"><Selector value={d.moneda} onChange={(e) => setD({ ...d, moneda: e.target.value })}><option>ARS</option><option>USD</option></Selector></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Crear fondo</Boton></div>
    </form>
  );
}

function FormOperacion({ fondo, alListo }: { fondo: Fondo; alListo: () => void }) {
  const { sociedad } = useSesion();
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const [d, setD] = useState({ tipo: 'suscripcion', fecha: hoyIso(), importe: '', cuotapartes: '', cuentaBancoId: '' });
  const m = useMutation({ mutationFn: () => api(`/caja/fondos/${fondo.id}/operaciones`, { cuerpo: { ...d, cuentaBancoId: d.tipo === 'saldo_inicial' ? null : d.cuentaBancoId, importe: n(d.importe), cuotapartes: n(d.cuotapartes) } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Operación"><Selector value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}><option value="suscripcion">Suscripción</option><option value="rescate">Rescate</option>{!fondo.operaciones?.length && <option value="saldo_inicial">Tenencia inicial (sin mover el banco)</option>}</Selector></Campo>
        <Campo etiqueta="Fecha"><Entrada type="date" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} /></Campo>
        <Campo etiqueta="Importe ($)"><Entrada inputMode="decimal" value={d.importe} onChange={(e) => setD({ ...d, importe: e.target.value })} required /></Campo>
        <Campo etiqueta="Cuotapartes" ayuda={d.tipo === 'rescate' ? `Hay ${numero(fondo.cuotapartes, 2)}` : undefined}><Entrada inputMode="decimal" value={d.cuotapartes} onChange={(e) => setD({ ...d, cuotapartes: e.target.value })} required /></Campo>
      </div>
      {d.tipo === 'saldo_inicial' ? (
        <p className="text-sm text-texto-suave">Las cuotapartes que ya tenías a esa fecha, como figuran en el extracto. No mueve ningún banco ni cuenta como ingreso.</p>
      ) : (
        <Campo etiqueta={d.tipo === 'suscripcion' ? 'Sale del banco' : 'Entra al banco'}>
          <Selector value={d.cuentaBancoId} onChange={(e) => setD({ ...d, cuentaBancoId: e.target.value })} required><option value="">Elegí el banco</option>{cuentas.data?.filter((c) => c.tipo === 'banco' && c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector>
        </Campo>
      )}
      {n(d.importe) > 0 && n(d.cuotapartes) > 0 && <p className="text-sm text-texto-suave">Valor de la cuotaparte: {numero(n(d.importe) / n(d.cuotapartes), 4)}</p>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}

function FormValor({ fondo, alListo }: { fondo: Fondo; alListo: () => void }) {
  const [d, setD] = useState({ fecha: hoyIso(), valorCuotaparte: '' });
  const m = useMutation({ mutationFn: () => api(`/caja/fondos/${fondo.id}/valores`, { cuerpo: { fecha: d.fecha, valorCuotaparte: n(d.valorCuotaparte) } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha"><Entrada type="date" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} /></Campo>
        <Campo etiqueta="Valor de la cuotaparte"><Entrada inputMode="decimal" value={d.valorCuotaparte} onChange={(e) => setD({ ...d, valorCuotaparte: e.target.value })} required autoFocus /></Campo>
      </div>
      {n(d.valorCuotaparte) > 0 && <p className="text-sm text-texto-suave">Valor de la tenencia: $ {numero(n(d.valorCuotaparte) * Number(fondo.cuotapartes), 0)}</p>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}
