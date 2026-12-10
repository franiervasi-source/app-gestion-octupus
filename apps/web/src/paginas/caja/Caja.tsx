import { NavLink, Outlet } from 'react-router-dom';
import { Aviso } from '../../componentes/ui';
import { useSesion } from '../../lib/sesion';

const PESTANAS = [
  { a: '/caja', t: 'Movimientos', fin: true },
  { a: '/caja/cheques', t: 'Cheques' },
  { a: '/caja/fondos', t: 'Fondos de inversión' },
  { a: '/caja/cuentas', t: 'Cuentas' },
  { a: '/caja/rubros', t: 'Rubros y reglas' },
];

export function Caja() {
  const { sociedad } = useSesion();
  return (
    <>
      <nav aria-label="Secciones de caja y bancos" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          {PESTANAS.map((p) => (
            <li key={p.a}>
              <NavLink end={p.fin} to={p.a} className={({ isActive }) => `-mb-px inline-block border-b-2 px-3 py-2.5 ${isActive ? 'border-tinta font-medium text-tinta' : 'border-transparent text-texto-suave hover:text-texto'}`}>{p.t}</NavLink>
            </li>
          ))}
        </ul>
      </nav>
      {sociedad ? <Outlet /> : <Aviso tipo="info">Bancos y cajas son de cada sociedad. Elegí una en el selector de arriba a la derecha.</Aviso>}
    </>
  );
}
