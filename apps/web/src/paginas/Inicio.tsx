import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Encabezado, Insignia } from '../componentes/ui';
import { api } from '../lib/api';
import { fecha, hoyIso, numero } from '../lib/formato';
import { useSesion } from '../lib/sesion';

interface Cotizacion {
  fecha: string;
  valor: string;
  tipo: string;
}

export function Inicio() {
  const { yo, modulos, sociedad } = useSesion();
  const hoy = hoyIso();
  const tc = useQuery({
    queryKey: ['tc-vigente', hoy],
    queryFn: () => api<Cotizacion | null>(`/tipo-cambio/vigente?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR&fecha=${hoy}`),
  });
  const disponibles = modulos.filter((m) => m.estado === 'disponible');
  const enConstruccion = modulos.filter((m) => m.estado === 'en_construccion');

  return (
    <>
      <Encabezado titulo={`Hola, ${yo.nombre.split(' ')[0]}`} descripcion={sociedad ? `Estás viendo ${sociedad.razonSocial}.` : 'Estás viendo todas las sociedades juntas.'} />

      <section className="mb-10 grid gap-px overflow-hidden rounded border border-linea bg-linea sm:grid-cols-3">
        <div className="bg-white p-5">
          <p className="text-sm text-texto-suave">Dólar BNA vendedor</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{tc.data ? `$ ${numero(tc.data.valor)}` : '—'}</p>
          <p className="mt-1 text-sm text-texto-suave">{tc.data ? `Cotización del ${fecha(tc.data.fecha)}` : 'Sin cotización cargada.'}</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-sm text-texto-suave">Módulos en uso</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{disponibles.length}</p>
          <p className="mt-1 text-sm text-texto-suave">de {modulos.length} a los que tenés acceso</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-sm text-texto-suave">Inicio de operación</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">01/01/2027</p>
          <p className="mt-1 text-sm text-texto-suave">Ejercicio: año calendario</p>
        </div>
      </section>

      <section>
        <h2 className="mb-3">Módulos</h2>
        <ul className="divide-y divide-linea rounded border border-linea bg-white">
          {[...disponibles, ...enConstruccion].map((m) => (
            <li key={m.codigo}>
              <Link to={m.codigo === 'plataforma' ? '/admin/usuarios' : `/m/${m.codigo}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-tinta-50">
                <span>
                  <span className="font-medium">{m.nombre}</span>
                  <span className="block text-sm text-texto-suave">{m.descripcion}</span>
                </span>
                {m.estado === 'disponible' ? <Insignia tono="positivo">Disponible</Insignia> : <Insignia>En construcción</Insignia>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
