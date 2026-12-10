import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Boton, Campo, Encabezado, Entrada, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Fila { id: string; fecha: string; tipo: string; letra: string | null; numero: string; cliente: string; cuit: string; condicionIva: string; netoGravado: string; exportacion: string; iva: string; total: string; cae: string | null }

const mesAnterior = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  const desde = d.toISOString().slice(0, 10);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return { desde, hasta: d.toISOString().slice(0, 10) };
};

/** Libro IVA Ventas del período: base para la DDJJ de IVA y el Libro IVA Digital. */
export function IvaVentas() {
  const { sociedad } = useSesion();
  const [r, setR] = useState(mesAnterior);
  const q = useQuery({ queryKey: ['conta-iva', sociedad?.id, r], queryFn: () => api<Fila[]>(`/contabilidad/iva-ventas?desde=${r.desde}&hasta=${r.hasta}`) });
  const t = (k: 'netoGravado' | 'exportacion' | 'iva' | 'total') => (q.data ?? []).reduce((a, f) => a + Number(f[k]), 0);
  const exportar = () =>
    descargarCsv(`iva-ventas-${sociedad?.codigo}-${r.desde}-a-${r.hasta}.csv`, [
      ['Fecha', 'Tipo', 'Letra', 'Número', 'Cliente', 'CUIT', 'Condición IVA', 'Neto gravado', 'Exportación', 'IVA 21%', 'Total', 'CAE'],
      ...(q.data ?? []).map((f) => [f.fecha, f.tipo, f.letra ?? '', f.numero, f.cliente, f.cuit, f.condicionIva, csvNumero(f.netoGravado), csvNumero(f.exportacion), csvNumero(f.iva), csvNumero(f.total), f.cae ?? '']),
      ['', '', '', '', 'Totales', '', '', csvNumero(t('netoGravado').toFixed(2)), csvNumero(t('exportacion').toFixed(2)), csvNumero(t('iva').toFixed(2)), csvNumero(t('total').toFixed(2)), ''],
    ]);
  return (
    <>
      <Encabezado titulo="Libro IVA Ventas" descripcion="Comprobantes emitidos en el período, en pesos. Las notas de crédito restan. Es la base de la declaración jurada de IVA." acciones={<Boton variante="secundario" onClick={exportar} disabled={!q.data?.length}>Descargar para el contador</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        <dl className="ml-auto grid grid-cols-3 gap-x-6 text-right text-sm">
          <div><dt className="text-texto-suave">Neto gravado</dt><dd className="font-semibold tabular-nums">{numero(t('netoGravado'))}</dd></div>
          <div><dt className="text-texto-suave">Exportación</dt><dd className="font-semibold tabular-nums">{numero(t('exportacion'))}</dd></div>
          <div><dt className="text-texto-suave">IVA débito</dt><dd className="font-semibold tabular-nums">{numero(t('iva'))}</dd></div>
        </dl>
      </div>
      <Tabla
        filas={q.data ?? []}
        clave={(f) => f.id}
        vacio="No hay comprobantes en el período."
        columnas={[
          { titulo: 'Fecha', celda: (f) => fecha(f.fecha) },
          { titulo: 'Comprobante', celda: (f) => <span className="tabular-nums">{f.tipo} {f.letra} {f.numero}</span> },
          { titulo: 'Cliente', celda: (f) => <>{f.cliente}<span className="block text-xs text-texto-suave">{f.cuit || 'Falta CUIT'}</span></> },
          { titulo: 'Neto gravado', numerica: true, celda: (f) => numero(f.netoGravado) },
          { titulo: 'Exportación', numerica: true, celda: (f) => (Number(f.exportacion) ? numero(f.exportacion) : '') },
          { titulo: 'IVA', numerica: true, celda: (f) => numero(f.iva) },
          { titulo: 'Total', numerica: true, celda: (f) => numero(f.total) },
        ]}
      />
    </>
  );
}
