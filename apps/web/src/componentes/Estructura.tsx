import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { aplicacionDeRuta } from '../lib/aplicaciones';
import { useSesion } from '../lib/sesion';
import { Marca } from './Marca';

/**
 * Estructura estilo SAP Fiori: barra superior fija (marca, inicio, sociedad, usuario)
 * y, fuera de la pantalla inicial, una barra de migas para saber dónde estás y volver.
 */
export function Estructura() {
  const { pathname } = useLocation();
  const app = pathname === '/' ? null : aplicacionDeRuta(pathname);

  return (
    <div className="min-h-screen bg-superficie">
      <BarraSuperior />
      {pathname !== '/' && (
        <nav aria-label="Ubicación" className="border-b border-linea bg-white">
          <ol className="mx-auto flex max-w-7xl items-center gap-2 px-5 py-2.5 text-sm lg:px-8">
            <li>
              <Link to="/" className="text-tinta hover:underline">
                Inicio
              </Link>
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
  );
}

function BarraSuperior() {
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
    <header className="sticky top-0 z-30 bg-tinta text-white shadow-[0_1px_0_rgba(0,0,0,0.15)]">
      <div className="mx-auto flex h-12 max-w-7xl items-center gap-4 px-5 lg:px-8">
        <Link to="/" className="flex items-center gap-2" aria-label="Octupus, ir al inicio">
          <Marca claro />
          <span className="text-[16px] font-semibold tracking-tight">Octupus</span>
        </Link>
        <NavLink to="/" end className={({ isActive }) => `hidden rounded px-2.5 py-1 text-sm sm:block ${isActive ? 'bg-white/15' : 'text-white/80 hover:bg-white/10 hover:text-white'}`}>
          Inicio
        </NavLink>
        <div className="ml-auto flex items-center gap-3">
          <label htmlFor="sociedad" className="sr-only">Sociedad</label>
          <select
            id="sociedad"
            value={sociedad?.id ?? ''}
            onChange={(e) => elegirSociedad(e.target.value || null)}
            className="h-8 max-w-[11rem] rounded border border-white/25 bg-tinta-700 px-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/40"
          >
            <option value="">Todas las sociedades</option>
            {sociedades.map((s) => (
              <option key={s.id} value={s.id}>{s.nombreCorto}</option>
            ))}
          </select>
          <div className="relative" ref={ref}>
            <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu" aria-label={`Menú de ${yo.nombre}`} className="grid h-8 w-8 place-items-center rounded-full bg-white text-sm font-semibold text-tinta">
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
