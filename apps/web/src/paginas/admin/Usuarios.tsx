import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fechaHora } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Asignacion {
  rolId: string;
  sociedadId: string | null;
}
interface UsuarioFila {
  id: string;
  email: string;
  nombre: string;
  activo: boolean;
  mfaActivo: boolean;
  debeCambiarClave: boolean;
  bloqueadoHasta: string | null;
  ultimoIngreso: string | null;
  roles: { rolId: string; rol: string; sociedadId: string | null; sociedad: string | null }[];
}
interface Rol {
  id: string;
  nombre: string;
  descripcion: string | null;
}

export function Usuarios() {
  const { puede } = useSesion();
  const usuarios = useQuery({ queryKey: ['usuarios'], queryFn: () => api<UsuarioFila[]>('/usuarios') });
  const [nuevo, setNuevo] = useState(false);
  const [editando, setEditando] = useState<UsuarioFila | null>(null);
  const [clave, setClave] = useState<{ email: string; clave: string } | null>(null);
  const editable = puede('plataforma:usuarios_editar');

  return (
    <>
      <Encabezado
        titulo="Usuarios"
        descripcion="Un usuario por persona. Todos ingresan con segundo factor; lo que pueden ver depende de sus roles."
        acciones={editable && <Boton onClick={() => setNuevo(true)}>Nuevo usuario</Boton>}
      />
      {clave && (
        <div className="mb-4">
          <Aviso tipo="ok">
            Clave temporal de {clave.email}: <strong className="tabular-nums tracking-wide">{clave.clave}</strong>. Pasásela por un canal seguro: no se vuelve a mostrar. Al ingresar va a tener que cambiarla y activar el segundo factor.
          </Aviso>
        </div>
      )}
      {usuarios.isError && <Aviso tipo="error">{mensajeDeError(usuarios.error)}</Aviso>}
      <Tabla
        filas={usuarios.data ?? []}
        clave={(u) => u.id}
        vacio={usuarios.isLoading ? 'Cargando…' : 'No hay usuarios.'}
        alClicFila={editable ? setEditando : undefined}
        columnas={[
          { titulo: 'Nombre', celda: (u) => <><span className="font-medium">{u.nombre}</span><span className="block text-texto-suave">{u.email}</span></> },
          { titulo: 'Roles', celda: (u) => (u.roles.length ? u.roles.map((r) => <span key={r.rolId + r.sociedadId} className="mr-1 inline-block"><Insignia tono="tinta">{r.rol}{r.sociedad ? ` en ${r.sociedad}` : ''}</Insignia></span>) : <span className="text-texto-suave">Sin roles</span>) },
          { titulo: 'Estado', celda: (u) => estado(u) },
          { titulo: 'Último ingreso', celda: (u) => fechaHora(u.ultimoIngreso) || <span className="text-texto-suave">Nunca</span> },
        ]}
      />
      <NuevoUsuario abierto={nuevo} alCerrar={() => setNuevo(false)} alCrear={(email, c) => setClave({ email, clave: c })} />
      {editando && <EditarUsuario usuario={editando} alCerrar={() => setEditando(null)} alClave={(c) => setClave({ email: editando.email, clave: c })} />}
    </>
  );
}

function estado(u: UsuarioFila) {
  if (!u.activo) return <Insignia tono="negativo">Inactivo</Insignia>;
  if (u.bloqueadoHasta && new Date(u.bloqueadoHasta) > new Date()) return <Insignia tono="atencion">Bloqueado</Insignia>;
  if (!u.mfaActivo || u.debeCambiarClave) return <Insignia tono="atencion">Falta primer ingreso</Insignia>;
  return <Insignia tono="positivo">Activo</Insignia>;
}

function EditorAsignaciones({ valor, alCambiar }: { valor: Asignacion[]; alCambiar: (a: Asignacion[]) => void }) {
  const { sociedades } = useSesion();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<Rol[]>('/roles') });
  return (
    <div className="space-y-2">
      {valor.map((a, i) => (
        <div key={i} className="flex gap-2">
          <Selector aria-label="Rol" value={a.rolId} onChange={(e) => alCambiar(valor.map((x, j) => (j === i ? { ...x, rolId: e.target.value } : x)))}>
            {(roles.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>{r.nombre}</option>
            ))}
          </Selector>
          <Selector aria-label="Sociedad" value={a.sociedadId ?? ''} onChange={(e) => alCambiar(valor.map((x, j) => (j === i ? { ...x, sociedadId: e.target.value || null } : x)))}>
            <option value="">Todas las sociedades</option>
            {sociedades.map((s) => (
              <option key={s.id} value={s.id}>{s.nombreCorto}</option>
            ))}
          </Selector>
          <Boton type="button" variante="secundario" aria-label="Quitar rol" onClick={() => alCambiar(valor.filter((_, j) => j !== i))}>Quitar</Boton>
        </div>
      ))}
      <Boton type="button" variante="texto" disabled={!roles.data?.length} onClick={() => alCambiar([...valor, { rolId: roles.data![0].id, sociedadId: null }])}>
        Agregar rol
      </Boton>
    </div>
  );
}

function NuevoUsuario({ abierto, alCerrar, alCrear }: { abierto: boolean; alCerrar: () => void; alCrear: (email: string, clave: string) => void }) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [asignaciones, setAsignaciones] = useState<Asignacion[]>([]);
  const m = useMutation({
    mutationFn: () => api<{ email: string; claveTemporal: string }>('/usuarios', { cuerpo: { nombre, email, asignaciones } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['usuarios'] });
      alCrear(r.email, r.claveTemporal);
      setNombre('');
      setEmail('');
      setAsignaciones([]);
      alCerrar();
    },
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <Dialogo abierto={abierto} titulo="Nuevo usuario" alCerrar={alCerrar} ancho="max-w-xl">
      <form onSubmit={enviar} className="space-y-4">
        {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
        <Campo etiqueta="Nombre y apellido">
          <Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
        </Campo>
        <Campo etiqueta="Email" ayuda="Con este email va a ingresar.">
          <Entrada type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Campo>
        <div>
          <p className="mb-2 text-sm font-medium">Roles</p>
          <EditorAsignaciones valor={asignaciones} alCambiar={setAsignaciones} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Boton type="button" variante="secundario" onClick={alCerrar}>Cancelar</Boton>
          <Boton type="submit" ocupado={m.isPending} disabled={!nombre || !email}>Crear usuario</Boton>
        </div>
      </form>
    </Dialogo>
  );
}

function EditarUsuario({ usuario, alCerrar, alClave }: { usuario: UsuarioFila; alCerrar: () => void; alClave: (c: string) => void }) {
  const qc = useQueryClient();
  const [asignaciones, setAsignaciones] = useState<Asignacion[]>(usuario.roles.map((r) => ({ rolId: r.rolId, sociedadId: r.sociedadId })));
  const [nombre, setNombre] = useState(usuario.nombre);
  const listo = () => {
    qc.invalidateQueries({ queryKey: ['usuarios'] });
    alCerrar();
  };
  const roles = useMutation({ mutationFn: () => api(`/usuarios/${usuario.id}/roles`, { metodo: 'PUT', cuerpo: { asignaciones } }), onSuccess: listo });
  const renombrar = useMutation({ mutationFn: () => api(`/usuarios/${usuario.id}`, { metodo: 'PATCH', cuerpo: { nombre } }), onSuccess: listo });
  const activo = useMutation({ mutationFn: () => api(`/usuarios/${usuario.id}`, { metodo: 'PATCH', cuerpo: { activo: !usuario.activo } }), onSuccess: listo });
  const clave = useMutation({ mutationFn: () => api<{ claveTemporal: string }>(`/usuarios/${usuario.id}/restablecer-clave`, { metodo: 'POST' }), onSuccess: (r) => { alClave(r.claveTemporal); listo(); } });
  const mfa = useMutation({ mutationFn: () => api(`/usuarios/${usuario.id}/restablecer-2fa`, { metodo: 'POST' }), onSuccess: listo });
  const error = renombrar.error ?? roles.error ?? activo.error ?? clave.error ?? mfa.error;

  return (
    <Dialogo abierto titulo={usuario.nombre} alCerrar={alCerrar} ancho="max-w-xl">
      <div className="space-y-6">
        {error && <Aviso tipo="error">{mensajeDeError(error)}</Aviso>}
        <section className="flex items-end gap-2">
          <div className="flex-1"><Campo etiqueta="Nombre y apellido"><Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} /></Campo></div>
          <Boton variante="secundario" disabled={nombre.trim().length < 2 || nombre === usuario.nombre} ocupado={renombrar.isPending} onClick={() => renombrar.mutate()}>Guardar nombre</Boton>
        </section>
        <section>
          <p className="mb-2 text-sm font-medium">Roles</p>
          <EditorAsignaciones valor={asignaciones} alCambiar={setAsignaciones} />
          <Boton className="mt-3" ocupado={roles.isPending} onClick={() => roles.mutate()}>Guardar roles</Boton>
        </section>
        <section className="space-y-3 border-t border-linea pt-5">
          <Accion titulo="Restablecer la clave" detalle="Genera una clave temporal y cierra sus sesiones. También lo desbloquea." boton="Restablecer clave" alHacer={() => clave.mutate()} ocupado={clave.isPending} />
          <Accion titulo="Restablecer el segundo factor" detalle="Para cuando cambió o perdió el celular. Lo vuelve a activar en el próximo ingreso." boton="Restablecer 2FA" alHacer={() => mfa.mutate()} ocupado={mfa.isPending} />
          <Accion titulo={usuario.activo ? 'Desactivar el usuario' : 'Reactivar el usuario'} detalle={usuario.activo ? 'No podrá ingresar y se cierran sus sesiones. Su historial se conserva.' : 'Vuelve a poder ingresar con su clave.'} boton={usuario.activo ? 'Desactivar' : 'Reactivar'} peligro={usuario.activo} alHacer={() => activo.mutate()} ocupado={activo.isPending} />
        </section>
      </div>
    </Dialogo>
  );
}

function Accion({ titulo, detalle, boton, alHacer, ocupado, peligro }: { titulo: string; detalle: string; boton: string; alHacer: () => void; ocupado: boolean; peligro?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-sm text-texto-suave">{detalle}</p>
      </div>
      <Boton variante={peligro ? 'peligro' : 'secundario'} className="shrink-0" ocupado={ocupado} onClick={alHacer}>{boton}</Boton>
    </div>
  );
}
