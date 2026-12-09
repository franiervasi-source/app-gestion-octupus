import { Link, Navigate, useParams } from 'react-router-dom';
import { Encabezado } from '../componentes/ui';
import { useSesion } from '../lib/sesion';

/** Página de un módulo de negocio. Mientras se construye, explica qué va a tener. */
export function Modulo() {
  const { codigo } = useParams();
  const { modulos } = useSesion();
  const m = modulos.find((x) => x.codigo === codigo);
  if (!m) return <Navigate to="/" replace />;
  if (m.codigo === 'plataforma') return <Navigate to="/admin/usuarios" replace />;
  return (
    <>
      <Encabezado titulo={m.nombre} descripcion={m.descripcion} />
      <div className="max-w-2xl rounded border border-dashed border-linea bg-white px-6 py-8">
        <p className="font-medium">Este módulo está en construcción.</p>
        <p className="mt-2 text-texto-suave">Tu acceso ya está configurado: cuando se publique, aparece acá sin que tengas que hacer nada. Mientras tanto, la información sigue en APPLYSYS y en las planillas actuales.</p>
        <Link to="/" className="mt-4 inline-block text-sm text-tinta hover:underline">Volver al inicio</Link>
      </div>
    </>
  );
}
