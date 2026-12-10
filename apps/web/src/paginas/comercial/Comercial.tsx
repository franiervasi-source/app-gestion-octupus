import { NavLink, Outlet } from 'react-router-dom';

const PESTANAS = [
  { a: '/comercial', t: 'Pipeline', fin: true },
  { a: '/comercial/forecast', t: 'Forecast' },
  { a: '/comercial/cotizador', t: 'Cotizador' },
  { a: '/comercial/matriz', t: 'Matriz de costos' },
];

export function Comercial() {
  return (
    <>
      <nav aria-label="Secciones de comercial" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          {PESTANAS.map((p) => (
            <li key={p.a}><NavLink end={p.fin} to={p.a} className={({ isActive }) => `-mb-px inline-block border-b-2 px-3 py-2.5 ${isActive ? 'border-tinta font-medium text-tinta' : 'border-transparent text-texto-suave hover:text-texto'}`}>{p.t}</NavLink></li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </>
  );
}
