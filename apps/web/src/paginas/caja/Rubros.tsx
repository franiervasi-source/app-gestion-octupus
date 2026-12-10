import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Encabezado, Entrada, Insignia, mensajeDeError, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { nombreRubro, type Rubro } from '../../lib/caja';
import { useSesion } from '../../lib/sesion';

interface Regla { id: string; patron: string; signo: string; rubroId: string; activo: boolean }
const SIGNO: Record<string, string> = { egreso: 'Sale plata', ingreso: 'Entra plata', ambos: 'Siempre' };

export function Rubros() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const rubros = useQuery({ queryKey: ['gestion-rubros'], queryFn: () => api<Rubro[]>('/gestion/rubros') });
  const reglas = useQuery({ queryKey: ['caja-reglas', sociedad?.id], queryFn: () => api<Regla[]>('/caja/reglas') });
  const editable = puede('caja:editar');
  const [nuevo, setNuevo] = useState({ categoria: '', subcategoria: '', excluirDelResultado: false });
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => ['gestion-rubros', 'caja-reglas'].includes(String(q.queryKey[0])) });
  const crear = useMutation({ mutationFn: () => api('/gestion/rubros', { cuerpo: nuevo }), onSuccess: () => { setNuevo({ categoria: '', subcategoria: '', excluirDelResultado: false }); refrescar(); } });
  const editarRubro = useMutation({ mutationFn: (x: { id: string; cambios: Partial<Rubro> }) => api(`/gestion/rubros/${x.id}`, { metodo: 'PATCH', cuerpo: x.cambios }), onSuccess: refrescar });
  const editarRegla = useMutation({ mutationFn: (x: { id: string; activo: boolean }) => api(`/caja/reglas/${x.id}`, { metodo: 'PATCH', cuerpo: { activo: x.activo } }), onSuccess: refrescar });
  const rubroDe = new Map((rubros.data ?? []).map((r) => [r.id, r]));
  const cats = [...new Set((rubros.data ?? []).map((r) => r.categoria))];
  return (
    <>
      <Encabezado titulo="Rubros y reglas" descripcion="Los rubros son las filas del EERR de gestión. Las reglas clasifican solos los movimientos que contienen un texto." />
      {(crear.isError || editarRubro.isError) && <div className="mb-4"><Aviso tipo="error">{mensajeDeError(crear.error ?? editarRubro.error)}</Aviso></div>}
      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3">Rubros</h2>
          {editable && (
            <form onSubmit={(e: FormEvent) => { e.preventDefault(); crear.mutate(); }} className="mb-4 grid grid-cols-5 items-end gap-2">
              <div className="col-span-2"><Campo etiqueta="Categoría"><Entrada list="categorias" value={nuevo.categoria} onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })} required /></Campo></div>
              <datalist id="categorias">{cats.map((c) => <option key={c} value={c} />)}</datalist>
              <div className="col-span-2"><Campo etiqueta="Subcategoría"><Entrada value={nuevo.subcategoria} onChange={(e) => setNuevo({ ...nuevo, subcategoria: e.target.value })} required /></Campo></div>
              <Boton type="submit" ocupado={crear.isPending}>Agregar</Boton>
            </form>
          )}
          <div className="overflow-hidden rounded border border-linea bg-white">
            {cats.map((c) => (
              <div key={c} className="border-b border-linea last:border-0">
                <p className="bg-superficie/60 px-3 py-1.5 text-sm font-medium">{c}</p>
                <ul className="text-sm">
                  {(rubros.data ?? []).filter((r) => r.categoria === c).map((r) => (
                    <li key={r.id} className="flex items-center gap-2 px-3 py-1 pl-6">
                      <span className={r.activo ? '' : 'text-texto-suave line-through'}>{r.subcategoria}</span>
                      {r.excluirDelResultado && <Insignia>No suma al resultado</Insignia>}
                      {editable && (
                        <span className="ml-auto flex gap-3 text-xs">
                          <button type="button" className="text-tinta hover:underline" onClick={() => editarRubro.mutate({ id: r.id, cambios: { excluirDelResultado: !r.excluirDelResultado } })}>{r.excluirDelResultado ? 'Que sume' : 'Que no sume'}</button>
                          <button type="button" className="text-tinta hover:underline" onClick={() => editarRubro.mutate({ id: r.id, cambios: { activo: !r.activo } })}>{r.activo ? 'Desactivar' : 'Activar'}</button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2 className="mb-3">Reglas de clasificación</h2>
          <p className="mb-3 text-sm text-texto-suave">Se crean desde Movimientos, al clasificar. Además de las reglas, la app aprende de lo que ya está clasificado.</p>
          <Tabla
            filas={reglas.data ?? []}
            clave={(r) => r.id}
            vacio="Todavía no hay reglas."
            columnas={[
              { titulo: 'Si contiene', celda: (r) => <span className={r.activo ? 'font-medium' : 'text-texto-suave line-through'}>{r.patron}</span> },
              { titulo: 'Cuando', celda: (r) => SIGNO[r.signo] },
              { titulo: 'Rubro', celda: (r) => nombreRubro(rubroDe.get(r.rubroId)) },
              { titulo: '', celda: (r) => editable && <button type="button" className="text-xs text-tinta hover:underline" onClick={() => editarRegla.mutate({ id: r.id, activo: !r.activo })}>{r.activo ? 'Desactivar' : 'Activar'}</button> },
            ]}
          />
        </section>
      </div>
    </>
  );
}
