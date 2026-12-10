import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Boton, Campo, Encabezado, Entrada, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Fila { id: string; fecha: string; numero: string | null; proveedor: string; cuit: string; pagado: string; ganancias: string; iva: string; iibb: string; suss: string }

export function RetencionesPracticadas() {
  const { sociedad } = useSesion();
  const [r, setR] = useState({ desde: new Date().toISOString().slice(0, 8) + '01', hasta: new Date().toISOString().slice(0, 10) });
  const q = useQuery({ queryKey: ['compras-ret', sociedad?.id, r], queryFn: () => api<Fila[]>(`/compras/retenciones-practicadas?desde=${r.desde}&hasta=${r.hasta}`) });
  const t = (k: keyof Fila) => (q.data ?? []).reduce((a, f) => a + Number(f[k]), 0);
  const exportar = () => descargarCsv(`retenciones-practicadas-${sociedad?.codigo}-${r.desde}-a-${r.hasta}.csv`, [
    ['Fecha', 'Orden de pago', 'Proveedor', 'CUIT', 'Pagado', 'Ret. Ganancias', 'Ret. IVA', 'Ret. IIBB', 'Ret. SUSS'],
    ...(q.data ?? []).map((f) => [f.fecha, f.numero ?? '', f.proveedor, f.cuit, csvNumero(f.pagado), csvNumero(f.ganancias), csvNumero(f.iva), csvNumero(f.iibb), csvNumero(f.suss)]),
  ]);
  return (
    <>
      <Encabezado titulo="Retenciones practicadas" descripcion="Lo que retuvimos al pagar a proveedores: hay que declararlo y depositarlo (SICORE / SIRE)." acciones={<Boton variante="secundario" onClick={exportar} disabled={!q.data?.length}>Descargar para el contador</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        <p className="ml-auto text-sm tabular-nums text-texto-suave">A depositar: Ganancias {numero(t('ganancias'))} · IVA {numero(t('iva'))} · IIBB {numero(t('iibb'))} · SUSS {numero(t('suss'))}</p>
      </div>
      <Tabla filas={q.data ?? []} clave={(f) => f.id} vacio="No hay retenciones en estas fechas." columnas={[
        { titulo: 'Fecha', celda: (f) => fecha(f.fecha) },
        { titulo: 'Orden', celda: (f) => f.numero },
        { titulo: 'Proveedor', celda: (f) => <>{f.proveedor}<span className="block text-xs text-texto-suave">{f.cuit}</span></> },
        { titulo: 'Ganancias', numerica: true, celda: (f) => numero(f.ganancias) },
        { titulo: 'IVA', numerica: true, celda: (f) => numero(f.iva) },
        { titulo: 'IIBB', numerica: true, celda: (f) => numero(f.iibb) },
        { titulo: 'SUSS', numerica: true, celda: (f) => numero(f.suss) },
      ]} />
    </>
  );
}
