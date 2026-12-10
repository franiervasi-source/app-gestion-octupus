import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Boton, Campo, Encabezado, Entrada, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';

interface Fila { id: string; fecha: string; numero: string | null; cliente: string; cuit: string; recibido: string; iva: string; ganancias: string; suss: string; iibb: string }

const primerDiaMes = () => new Date().toISOString().slice(0, 8) + '01';

/** Retenciones sufridas en los cobros: el estudio contable las necesita para las declaraciones juradas. */
export function Retenciones() {
  const [r, setR] = useState({ desde: primerDiaMes(), hasta: new Date().toISOString().slice(0, 10) });
  const q = useQuery({ queryKey: ['ventas-retenciones', r], queryFn: () => api<Fila[]>(`/ventas/retenciones?desde=${r.desde}&hasta=${r.hasta}`) });
  const tot = useMemo(() => (q.data ?? []).reduce((a, f) => ({ iva: a.iva + Number(f.iva), ganancias: a.ganancias + Number(f.ganancias), suss: a.suss + Number(f.suss), iibb: a.iibb + Number(f.iibb) }), { iva: 0, ganancias: 0, suss: 0, iibb: 0 }), [q.data]);
  const csv = () => {
    const filas = [['Fecha', 'Recibo', 'Cliente', 'CUIT', 'Recibido', 'Ret. IVA', 'Ret. Ganancias', 'Ret. SUSS', 'Ret. IIBB'], ...(q.data ?? []).map((f) => [f.fecha, f.numero ?? '', f.cliente, f.cuit, f.recibido, f.iva, f.ganancias, f.suss, f.iibb])];
    const texto = filas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }));
    a.download = `retenciones-sufridas-${r.desde}-a-${r.hasta}.csv`;
    a.click();
  };
  return (
    <>
      <Encabezado titulo="Retenciones sufridas" descripcion="Lo que retuvieron los clientes al pagar, por cobro. Se descarga para el estudio contable." acciones={<Boton variante="secundario" onClick={csv} disabled={!q.data?.length}>Descargar para el contador</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        <p className="ml-auto text-sm tabular-nums text-texto-suave">IVA {numero(tot.iva)} · Ganancias {numero(tot.ganancias)} · SUSS {numero(tot.suss)} · IIBB {numero(tot.iibb)}</p>
      </div>
      <Tabla
        filas={q.data ?? []}
        clave={(f) => f.id}
        vacio="No hay cobros con retenciones en estas fechas."
        columnas={[
          { titulo: 'Fecha', celda: (f) => fecha(f.fecha) },
          { titulo: 'Recibo', celda: (f) => f.numero },
          { titulo: 'Cliente', celda: (f) => <>{f.cliente}<span className="block text-xs text-texto-suave">{f.cuit}</span></> },
          { titulo: 'IVA', numerica: true, celda: (f) => numero(f.iva) },
          { titulo: 'Ganancias', numerica: true, celda: (f) => numero(f.ganancias) },
          { titulo: 'SUSS', numerica: true, celda: (f) => numero(f.suss) },
          { titulo: 'IIBB', numerica: true, celda: (f) => numero(f.iibb) },
        ]}
      />
    </>
  );
}
