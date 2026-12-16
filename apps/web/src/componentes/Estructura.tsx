import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { APLICACIONES, aplicacionDeRuta, GRUPOS, ICONOS } from '../lib/aplicaciones';
import { useSesion } from '../lib/sesion';
import { Marca } from './Marca';

/**
 * Menú lateral fijo con los módulos agrupados como en el inicio (solo los que el usuario puede ver),
 * barra superior con la sociedad y el usuario, y migas para saber dónde estás.
 */
export function Estructura() {
  const { pathname } = useLocation();
  const app = pathname === '/' ? null : aplicacionDeRuta(pathname);
  const [menuAbierto, setMenuAbierto] = useState(false);
  useEffect(() => setMenuAbierto(false), [pathname]);
  // Cada entrada a una pantalla suma una visita: el inicio muestra primero las que más usa cada uno
  useEffect(() => {
    if (app) api('/inicio/uso', { cuerpo: { aplicacion: app.id } }).catch(() => undefined);
  }, [app?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen bg-superficie lg:flex">
      <MenuLateral abierto={menuAbierto} alCerrar={() => setMenuAbierto(false)} />
      <div className="min-w-0 flex-1">
        <BarraSuperior alAbrirMenu={() => setMenuAbierto(true)} />
        {pathname !== '/' && (
          <nav aria-label="Ubicación" className="border-b border-linea bg-white">
            <ol className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-2.5 text-sm lg:px-8">
              <li>
                <Link to="/" className="text-tinta hover:underline">Inicio</Link>
              </li>
              {app && (
                <>
                  <li aria-hidden="true" className="text-texto-suave">›</li>
                  <li className="text-texto-suave">{app.grupo}</li>
                  <li aria-hidden="true" className="text-texto-suave">›</li>
                  <li aria-current="page" className="font-medium">{app.nombre}</li>
                </>
              )}
            </ol>
          </nav>
        )}
        <main className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function MenuLateral({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  const { puede } = useSesion();
  const { pathname } = useLocation();
  const actual = pathname === '/' ? null : aplicacionDeRuta(pathname);
  const visibles = APLICACIONES.filter((a) => puede(a.permiso));
  return (
    <>
      {abierto && <button type="button" aria-label="Cerrar el menú" onClick={alCerrar} className="fixed inset-0 z-40 bg-noche/40 lg:hidden" />}
      <aside
        aria-label="Módulos"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-noche text-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${abierto ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <Link to="/" className="flex h-14 shrink-0 items-center gap-2.5 px-5" aria-label="Octupus, ir al inicio">
          <Marca claro />
          <span className="font-titulo text-[17px] font-bold tracking-wide">OCTUPUS</span>
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 pb-6">
          <NavLink to="/" end className={({ isActive }) => `mb-3 flex items-center gap-3 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#4DA3D9]' : 'text-white/75 hover:bg-white/5 hover:text-white'}`}>
            Inicio
          </NavLink>
          {GRUPOS.map((g) => {
            const apps = visibles.filter((a) => a.grupo === g);
            if (!apps.length) return null;
            return (
              <section key={g} className="mb-4" aria-labelledby={`menu-${g}`}>
                <h2 id={`menu-${g}`} className="mb-1 px-3 font-sans text-[12px] font-semibold text-cielo-claro">{g}</h2>
                <ul>
                  {apps.map((a) => {
                    const activa = actual?.id === a.id;
                    return (
                      <li key={a.id}>
                        <Link to={a.ruta} aria-current={activa ? 'page' : undefined} className={`flex items-center gap-3 rounded-md px-3 py-[7px] text-[13.5px] ${activa ? 'bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_#4DA3D9]' : 'text-white/75 hover:bg-white/5 hover:text-white'}`}>
                          <span className="h-4 w-4 shrink-0 opacity-80">{ICONOS[a.icono]}</span>
                          <span className="truncate">{a.nombre}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

function BarraSuperior({ alAbrirMenu }: { alAbrirMenu: () => void }) {
  const { yo, sociedades, sociedad, elegirSociedad, salir } = useSesion();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cerrar = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener('mousedown', cerrar);
    return () => document.removeEventListener('mousedown', cerrar);
  }, []);
  const iniciales = yo.nombre.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-linea bg-white">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-5 lg:px-8">
        <button type="button" onClick={alAbrirMenu} aria-label="Abrir el menú de módulos" className="grid h-10 w-10 place-items-center rounded-md text-texto hover:bg-superficie lg:hidden">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label="Octupus, ir al inicio">
          <Marca />
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <label htmlFor="sociedad" className="sr-only">Sociedad</label>
          <select
            id="sociedad"
            value={sociedad?.id ?? ''}
            onChange={(e) => elegirSociedad(e.target.value || null)}
            className="h-9 max-w-[13rem] rounded-md border border-linea bg-white px-2 text-sm text-texto focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15"
          >
            <option value="">Todas las sociedades</option>
            {sociedades.map((s) => (
              <option key={s.id} value={s.id}>{s.nombreCorto}</option>
            ))}
          </select>
          <div className="relative" ref={ref}>
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu" aria-label={`Menú de ${yo.nombre}`} className="grid h-9 w-9 place-items-center rounded-full bg-tinta text-sm font-semibold text-white">
              {iniciales}
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 mt-2 w-64 rounded-lg border border-linea bg-white py-2 text-texto shadow-lg">
                <p className="px-4 font-medium">{yo.nombre}</p>
                <p className="truncate px-4 pb-2 text-sm text-texto-suave">{yo.email}</p>
                <div className="border-t border-linea pt-1">
                  <button type="button" role="menuitem" onClick={salir} className="w-full px-4 py-2 text-left text-sm hover:bg-tinta-50">
                    Cerrar sesión
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
