import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Boton, Campo, Encabezado, Entrada, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { useSesion } from '../../lib/sesion';

interface Rol {
  id: string;
  nombre: string;
  descripcion: string | null;
  esSistema: boolean;
  permisos: string[];
}
interface ModuloCatalogo {
  codigo: string;
  nombre: string;
  permisos: { codigo: string; nombre: string }[];
}

/** Roles a la izquierda; a la derecha, la matriz de permisos por módulo del rol elegido. */
export function Roles() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Rol[]>('/roles') });
  const catalogo = useQuery({ queryKey: ['catalogo-permisos'], queryFn: () => api<ModuloCatalogo[]>('/roles/catalogo') });
  const [elegidoId, setElegidoId] = useState<string | 'nuevo' | null>(null);
  const editable = puede('plataforma:roles_editar');
  const elegido = elegidoId === 'nuevo' ? { id: '', nombre: '', descripcion: '', esSistema: false, permisos: [] } : (roles.data?.find((r) => r.id === elegidoId) ?? roles.data?.[0]);

  return (
    <>
      <Encabezado titulo="Roles y permisos" descripcion="Un rol agrupa permisos. A cada usuario se le asignan roles, para todas las sociedades o para una en particular." acciones={editable && <Boton variante="secundario" onClick={() => setElegidoId('nuevo')}>Nuevo rol</Boton>} />
      {roles.isError && <Aviso tipo="error">{mensajeDeError(roles.error)}</Aviso>}
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <ul className="h-fit divide-y divide-linea rounded border border-linea bg-white">
          {(roles.data ?? []).map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setElegidoId(r.id)} className={`w-full px-4 py-3 text-left hover:bg-tinta-50 ${elegido?.id === r.id ? 'bg-tinta-50' : ''}`} aria-current={elegido?.id === r.id}>
                <span className="font-medium">{r.nombre}</span>
                <span className="block text-sm text-texto-suave">{r.permisos.length} permisos</span>
              </button>
            </li>
          ))}
        </ul>
        {elegido && catalogo.data && <EditorRol key={elegido.id || 'nuevo'} rol={elegido} catalogo={catalogo.data} editable={editable} alGuardar={(id) => { qc.invalidateQueries({ queryKey: ['roles'] }); setElegidoId(id); }} />}
      </div>
    </>
  );
}

function EditorRol({ rol, catalogo, editable, alGuardar }: { rol: Rol; catalogo: ModuloCatalogo[]; editable: boolean; alGuardar: (id: string) => void }) {
  const [nombre, setNombre] = useState(rol.nombre);
  const [descripcion, setDescripcion] = useState(rol.descripcion ?? '');
  const [permisos, setPermisos] = useState(new Set(rol.permisos));
  const [guardado, setGuardado] = useState(false);
  const m = useMutation({
    mutationFn: () => (rol.id ? api<{ id: string }>(`/roles/${rol.id}`, { metodo: 'PATCH', cuerpo: { nombre, descripcion, permisos: [...permisos] } }) : api<{ id: string }>('/roles', { cuerpo: { nombre, descripcion, permisos: [...permisos] } })),
    onSuccess: (r) => {
      setGuardado(true);
      alGuardar(r.id);
    },
  });
  const alternar = (p: string) => {
    setGuardado(false);
    const s = new Set(permisos);
    s.has(p) ? s.delete(p) : s.add(p);
    setPermisos(s);
  };
  return (
    <section className="rounded border border-linea bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Nombre">
          <Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={!editable} />
        </Campo>
        <Campo etiqueta="Descripción">
          <Entrada value={descripcion} onChange={(e) => setDescripcion(e.target.value)} disabled={!editable} />
        </Campo>
      </div>
      <table className="mt-6 w-full text-sm">
        <thead>
          <tr className="border-b border-linea text-left text-texto-suave">
            <th scope="col" className="py-2 font-medium">Módulo</th>
            <th scope="col" className="py-2 font-medium">Permisos</th>
          </tr>
        </thead>
        <tbody>
          {catalogo.map((mod) => (
            <tr key={mod.codigo} className="border-b border-linea last:border-0">
              <th scope="row" className="w-56 py-3 pr-4 text-left align-top font-medium">{mod.nombre}</th>
              <td className="py-3">
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {mod.permisos.map((p) => (
                    <label key={p.codigo} className="inline-flex items-center gap-2">
                      <input type="checkbox" className="h-4 w-4 accent-tinta" checked={permisos.has(p.codigo)} onChange={() => alternar(p.codigo)} disabled={!editable} />
                      {p.nombre}
                    </label>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="mt-5 flex items-center gap-3">
          <Boton onClick={() => m.mutate()} ocupado={m.isPending} disabled={nombre.length < 2}>{rol.id ? 'Guardar cambios' : 'Crear rol'}</Boton>
          {guardado && <span className="text-sm text-positivo">Guardado. Los usuarios con este rol ven el cambio en su próxima acción.</span>}
          {m.isError && <span className="text-sm text-negativo">{mensajeDeError(m.error)}</span>}
        </div>
      )}
    </section>
  );
}
