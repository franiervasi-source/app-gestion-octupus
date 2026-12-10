import { NavLink, Outlet } from 'react-router-dom';
import { Aviso } from '../../componentes/ui';
import { useSesion } from '../../lib/sesion';

const PESTANAS = [
  { a: '/contabilidad', t: 'Libro diario', fin: true },
  { a: '/contabilidad/mayor', t: 'Mayor' },
  { a: '/contabilidad/sumas-y-saldos', t: 'Sumas y saldos' },
  { a: '/contabilidad/iva-ventas', t: 'IVA ventas' },
  { a: '/contabilidad/plan', t: 'Plan de cuentas' },
  { a: '/contabilidad/erp', t: 'Datos del ERP' },
  { a: '/contabilidad/configuracion', t: 'Configuración y cierre' },
];

export interface Cuenta { id: string; codigo: string; nombre: string; tipo: string; imputable: boolean; rubroGestion: string | null; activo: boolean }

/** Marco de contabilidad: siempre trabaja sobre la sociedad elegida arriba. */
export function Contabilidad() {
  const { sociedad } = useSesion();
  return (
    <>
      <nav aria-label="Secciones de contabilidad" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          {PESTANAS.map((p) => (
            <li key={p.a}>
              <NavLink end={p.fin} to={p.a} className={({ isActive }) => `-mb-px inline-block border-b-2 px-3 py-2.5 ${isActive ? 'border-tinta font-medium text-tinta' : 'border-transparent text-texto-suave hover:text-texto'}`}>
                {p.t}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {sociedad ? <Outlet /> : <Aviso tipo="info">La contabilidad es de cada sociedad. Elegí una en el selector de arriba a la derecha.</Aviso>}
    </>
  );
}

export const primerDiaDelAnio = () => `${new Date().getFullYear()}-01-01`;
export const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
