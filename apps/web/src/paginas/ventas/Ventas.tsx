import { NavLink, Outlet } from 'react-router-dom';

const PESTANAS = [
  { a: '/ventas', t: 'Plan de facturación', fin: true },
  { a: '/ventas/comprobantes', t: 'Comprobantes' },
  { a: '/ventas/cobros', t: 'Cobros' },
  { a: '/ventas/cuenta-corriente', t: 'Cuenta corriente' },
  { a: '/ventas/proyectada', t: 'Cobranza proyectada' },
  { a: '/ventas/retenciones', t: 'Retenciones sufridas' },
  { a: '/ventas/clientes', t: 'Clientes' },
  { a: '/ventas/historicos', t: 'Históricos APPLYSYS' },
];

/** Marco del módulo de ventas: pestañas para moverse entre sus pantallas. */
export function Ventas() {
  return (
    <>
      <nav aria-label="Secciones de ventas" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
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
      <Outlet />
    </>
  );
}
