import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import { Marca } from './Marca';

/** Grupos del menú, por cómo se trabaja. Un módulo sin permiso no aparece. */
const GRUPOS: { titulo: string; modulos: string[] }[] = [
  { titulo: 'Gestión', modulos: ['gestion'] },
  { titulo: 'Operación', modulos: ['ventas', 'contratos', 'caja', 'compras', 'comercial', 'proyectos', 'rrhh'] },
  { titulo: 'Configuración', modulos: ['maestros', 'asistente'] },
];

const ADMIN = [
  { ruta: '/admin/usuarios', nombre: 'Usuarios', permiso: 'plataforma:usuarios_ver' },
  { ruta: '/admin/roles', nombre: 'Roles y permisos', permiso: 'plataforma:roles_ver' },
  { ruta: '/admin/sociedades', nombre: 'Sociedades', permiso: 'plataforma:sociedades_ver' },
  { ruta: '/admin/tipo-cambio', nombre: 'Tipo de cambio', permiso: 'plataforma:tipo_cambio_ver' },
  { ruta: '/admin/auditoria', nombre: 'Auditoría', permiso: 'plataforma:auditoria_ver' },
];

const enlace = ({ isActive }: { isActive: boolean }) =>
  `flex items-center justify-between rounded px-3 py-1.5 text-[14px] ${isActive ? 'bg-white/15 font-medium text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`;

export function Estructura() {
  const { yo, modulos, sociedades, sociedad, elegirSociedad, puede, salir } = useSesion();
  const [menuMovil, setMenuMovil] = useState(false);
  const admin = ADMIN.filter((a) => puede(a.permiso));

  const menu = (
    <nav aria-label="Módulos" className="flex h-full flex-col gap-6 overflow-y-auto px-3 py-5">
      <NavLink to="/" className="flex items-center gap-2.5 px-3 text-white" onClick={() => setMenuMovil(false)}>
        <Marca claro />
        <span className="text-[17px] font-semibold tracking-tight">Octupus</span>
      </NavLink>

      <div className="px-3">
        <label htmlFor="sociedad" className="mb-1 block text-xs text-white/60">
          Sociedad
        </label>
        <select id="sociedad" value={sociedad?.id ?? ''} onChange={(e) => elegirSociedad(e.target.value || null)} className="h-9 w-full rounded border border-white/20 bg-tinta-700 px-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/40">
          <option value="">Todas (consolidado)</option>
          {sociedades.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombreCorto}
            </option>
          ))}
        </select>
      </div>

      {GRUPOS.map((g) => {
        const ms = modulos.filter((m) => g.modulos.includes(m.codigo));
        if (!ms.length) return null;
        return (
          <div key={g.titulo}>
            <p className="mb-1 px-3 text-xs text-white/50">{g.titulo}</p>
            <ul className="space-y-0.5">
              {ms.map((m) => (
                <li key={m.codigo}>
                  <NavLink to={`/m/${m.codigo}`} className={enlace} onClick={() => setMenuMovil(false)}>
                    <span>{m.nombre}</span>
                    {m.estado === 'en_construccion' && <span className="h-1.5 w-1.5 rounded-full bg-white/35" title="En construcción" />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {admin.length > 0 && (
        <div>
          <p className="mb-1 px-3 text-xs text-white/50">Administración</p>
          <ul className="space-y-0.5">
            {admin.map((a) => (
              <li key={a.ruta}>
                <NavLink to={a.ruta} className={enlace} onClick={() => setMenuMovil(false)}>
                  {a.nombre}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-auto border-t border-white/15 px-3 pt-4 text-sm text-white/80">
        <p className="font-medium text-white">{yo.nombre}</p>
        <p className="truncate text-xs text-white/60">{yo.email}</p>
        <button type="button" onClick={salir} className="mt-2 text-xs text-white/80 underline-offset-2 hover:underline">
          Cerrar sesión
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="hidden bg-tinta lg:sticky lg:top-0 lg:block lg:h-screen">{menu}</aside>
      <div className="flex items-center justify-between bg-tinta px-4 py-3 lg:hidden">
        <span className="flex items-center gap-2 text-white">
          <Marca claro /> <span className="font-semibold">Octupus</span>
        </span>
        <button type="button" onClick={() => setMenuMovil(true)} className="rounded border border-white/30 px-3 py-1 text-sm text-white" aria-expanded={menuMovil}>
          Menú
        </button>
      </div>
      {menuMovil && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Cerrar menú" className="absolute inset-0 bg-texto/40" onClick={() => setMenuMovil(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-tinta">{menu}</aside>
        </div>
      )}
      <main className="min-w-0 px-5 py-8 lg:px-10">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
