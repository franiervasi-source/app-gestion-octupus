import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { APLICACIONES, GRUPOS, ICONOS, type Aplicacion } from '../lib/aplicaciones';
import { fecha, hoyIso, numero } from '../lib/formato';
import { useSesion } from '../lib/sesion';

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Pantalla inicial estilo launchpad: mosaicos agrupados; un clic lleva a cada aplicación. */
export function Inicio() {
  const { yo, modulos, sociedad, puede } = useSesion();
  const [busqueda, setBusqueda] = useState('');
  const estadoModulo = useMemo(() => new Map(modulos.map((m) => [m.codigo, m.estado])), [modulos]);
  const visibles = APLICACIONES.filter((a) => puede(a.permiso));
  const q = normalizar(busqueda.trim());
  const filtradas = q ? visibles.filter((a) => normalizar(`${a.nombre} ${a.descripcion} ${a.grupo}`).includes(q)) : visibles;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>Hola, {yo.nombre.split(' ')[0]}</h1>
          <p className="mt-1 text-texto-suave">{sociedad ? `Trabajando en ${sociedad.razonSocial}.` : 'Viendo todas las sociedades juntas.'} Elegí a dónde querés ir.</p>
        </div>
        <div className="w-full sm:w-80">
          <label htmlFor="buscar-app" className="sr-only">Buscar aplicación</label>
          <input
            id="buscar-app"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar: facturas, usuarios, caja…"
            className="h-10 w-full rounded border border-linea bg-white px-3 text-sm focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15"
          />
        </div>
      </div>

      {GRUPOS.map((g) => {
        const apps = filtradas.filter((a) => a.grupo === g);
        if (!apps.length) return null;
        return (
          <section key={g} className="mb-9" aria-labelledby={`grupo-${g}`}>
            <h2 id={`grupo-${g}`} className="mb-3 text-[15px] font-semibold text-texto">{g}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
              {apps.map((a) => (
                <li key={a.id}>
                  <Mosaico app={a} enConstruccion={estadoModulo.get(a.modulo) === 'en_construccion'} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {q && !filtradas.length && <p className="text-texto-suave">Ninguna aplicación coincide con “{busqueda}”.</p>}
    </>
  );
}

function Mosaico({ app, enConstruccion }: { app: Aplicacion; enConstruccion: boolean }) {
  return (
    <Link
      to={app.ruta}
      className={`group flex h-44 w-full flex-col rounded-md sm:w-44 border bg-white p-4 transition-colors hover:border-tinta focus-visible:border-tinta ${enConstruccion ? 'border-linea' : 'border-linea shadow-[0_1px_2px_rgba(24,32,43,0.06)]'}`}
    >
      <span className="text-[15px] font-semibold leading-snug">{app.nombre}</span>
      <span className="mt-1 text-[13px] leading-snug text-texto-suave">{app.descripcion}</span>
      <span className="mt-auto flex items-end justify-between gap-2">
        <span className={`h-7 w-7 ${enConstruccion ? 'text-texto-suave/60' : 'text-tinta'}`}>{ICONOS[app.icono]}</span>
        {enConstruccion ? <span className="text-xs text-texto-suave">En construcción</span> : <Indicador id={app.id} />}
      </span>
    </Link>
  );
}

/** Dato vivo en el mosaico, como los KPI de los mosaicos de SAP. */
function Indicador({ id }: { id: string }) {
  const hoy = hoyIso();
  const tc = useQuery({ queryKey: ['tc-vigente', hoy], queryFn: () => api<{ valor: string; fecha: string } | null>(`/tipo-cambio/vigente?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR&fecha=${hoy}`), enabled: id === 'tipo-cambio' });
  const usuarios = useQuery({ queryKey: ['usuarios'], queryFn: () => api<{ activo: boolean }[]>('/usuarios'), enabled: id === 'usuarios' });
  if (id === 'tipo-cambio' && tc.data) return <Kpi valor={numero(tc.data.valor, 0)} detalle={`BNA ${fecha(tc.data.fecha).slice(0, 5)}`} />;
  if (id === 'usuarios' && usuarios.data) return <Kpi valor={String(usuarios.data.filter((u) => u.activo).length)} detalle="activos" />;
  return null;
}

function Kpi({ valor, detalle }: { valor: string; detalle: string }) {
  return (
    <span className="text-right leading-none">
      <span className="block text-[26px] font-semibold tabular-nums text-tinta">{valor}</span>
      <span className="text-xs text-texto-suave">{detalle}</span>
    </span>
  );
}
