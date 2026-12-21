import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Boton, Campo, Encabezado, Entrada, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Cuenta } from './Contabilidad';

export function Configuracion() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const cuentas = useQuery({ queryKey: ['conta-cuentas'], queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const auto = useQuery({ queryKey: ['conta-auto'], queryFn: () => api<{ clave: string; nombre: string; cuentaId: string | null }[]>('/contabilidad/cuentas-automaticas') });
  const cierre = useQuery({ queryKey: ['conta-cierre'], queryFn: () => api<{ cerradoHasta: string | null }>('/contabilidad/cierre') });
  const [hasta, setHasta] = useState('');
  const aprobar = puede('contabilidad:aprobar');
  const fijar = useMutation({ mutationFn: (x: { clave: string; cuentaId: string }) => api(`/contabilidad/cuentas-automaticas/${x.clave}`, { metodo: 'PUT', cuerpo: { cuentaId: x.cuentaId } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['conta-auto'] }) });
  const cerrar = useMutation({ mutationFn: () => api('/contabilidad/cierre', { metodo: 'PUT', cuerpo: { cerradoHasta: hasta } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['conta-cierre'] }) });
  const [ejercicio, setEjercicio] = useState(new Date().getFullYear());
  const [confirmar, setConfirmar] = useState(false);
  const alTerminar = () => {
    setConfirmar(false);
    for (const k of ['conta-cierre', 'conta-diario', 'conta-sys', 'conta-mayor']) qc.invalidateQueries({ queryKey: [k] });
  };
  const cerrarEjercicio = useMutation({ mutationFn: () => api<{ cierre: { numero: number }; apertura: { numero: number }; total: string }>('/contabilidad/cierre-ejercicio', { metodo: 'POST', cuerpo: { ejercicio } }), onSuccess: alTerminar });
  const reabrirEjercicio = useMutation({ mutationFn: () => api('/contabilidad/reabrir-ejercicio', { metodo: 'POST', cuerpo: { ejercicio } }), onSuccess: alTerminar });
  const imputables = (cuentas.data ?? []).filter((c) => c.imputable && c.activo);
  return (
    <>
      <Encabezado titulo="Configuración y cierre" descripcion="A qué cuentas van los asientos que se arman solos, hasta qué fecha está cerrada la contabilidad y el cierre del ejercicio." />
      {(fijar.isError || cerrar.isError || cerrarEjercicio.isError || reabrirEjercicio.isError) && (
        <div className="mb-4"><Aviso tipo="error">{mensajeDeError(fijar.error ?? cerrar.error ?? cerrarEjercicio.error ?? reabrirEjercicio.error)}</Aviso></div>
      )}
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3">Cuentas de los asientos automáticos</h2>
          <div className="space-y-3">
            {auto.data?.map((a) => (
              <Campo key={a.clave} etiqueta={a.nombre}>
                <Selector value={a.cuentaId ?? ''} disabled={!aprobar} onChange={(e) => fijar.mutate({ clave: a.clave, cuentaId: e.target.value })}>
                  <option value="">Sin asignar</option>
                  {imputables.map((c) => <option key={c.id} value={c.id}>{c.codigo} {c.nombre}</option>)}
                </Selector>
              </Campo>
            ))}
          </div>
        </section>
        <section>
          <h2 className="mb-3">Cierre contable</h2>
          <p className="mb-4 text-sm text-texto-suave">
            {cierre.data?.cerradoHasta ? <>La contabilidad está cerrada hasta el <b>{fecha(cierre.data.cerradoHasta)}</b>. No se pueden registrar asientos, facturas ni cobros con fecha anterior.</> : 'La contabilidad no tiene períodos cerrados.'}
          </p>
          {aprobar && (
            <div className="flex items-end gap-2">
              <Campo etiqueta="Cerrar hasta" ayuda="Para reabrir, poné una fecha anterior"><Entrada type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
              <Boton disabled={!hasta} ocupado={cerrar.isPending} onClick={() => cerrar.mutate()}>Guardar cierre</Boton>
            </div>
          )}
          <h2 className="mb-3 mt-8">Cierre del ejercicio</h2>
          <p className="mb-4 text-sm text-texto-suave">
            Como en APPLYSYS: el asiento de cierre del 31/12 cancela todas las cuentas y el de apertura del 01/01 las vuelve a abrir con el mismo saldo, también las de ingresos y gastos. Después la contabilidad queda cerrada hasta el 31/12.
          </p>
          {cerrarEjercicio.data && (
            <div className="mb-4">
              <Aviso tipo="ok">Ejercicio {ejercicio} cerrado: asiento de cierre N.º {cerrarEjercicio.data.cierre.numero} y de apertura N.º {cerrarEjercicio.data.apertura.numero} del {ejercicio + 1}.</Aviso>
            </div>
          )}
          {reabrirEjercicio.isSuccess && <div className="mb-4"><Aviso tipo="ok">Se deshizo el cierre del ejercicio {ejercicio}.</Aviso></div>}
          {aprobar && (
            <div className="flex flex-wrap items-end gap-2">
              <Campo etiqueta="Ejercicio"><Entrada type="number" min={2020} max={2100} value={ejercicio} onChange={(e) => { setEjercicio(Number(e.target.value)); setConfirmar(false); }} className="w-28" /></Campo>
              {confirmar ? (
                <>
                  <Boton ocupado={cerrarEjercicio.isPending} onClick={() => cerrarEjercicio.mutate()}>Confirmar cierre de {ejercicio}</Boton>
                  <Boton variante="secundario" onClick={() => setConfirmar(false)}>Cancelar</Boton>
                </>
              ) : (
                <Boton onClick={() => { setConfirmar(true); cerrarEjercicio.reset(); reabrirEjercicio.reset(); }}>Cerrar ejercicio</Boton>
              )}
              <Boton variante="peligro" ocupado={reabrirEjercicio.isPending} onClick={() => { cerrarEjercicio.reset(); reabrirEjercicio.mutate(); }}>Deshacer cierre</Boton>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
