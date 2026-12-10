import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Boton, Campo, Encabezado, Entrada, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Fila { id: string; fecha: string; tipo: string; letra: string | null; numero: string; proveedor: string; cuit: string; neto: string; iva: string; percepcionIva: string; percepcionIibb: string; noGravado: string; total: string }
const mesAnterior = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); const desde = d.toISOString().slice(0, 10); d.setMonth(d.getMonth() + 1); d.setDate(0); return { desde, hasta: d.toISOString().slice(0, 10) }; };

export function IvaCompras() {
  const { sociedad } = useSesion();
  const [r, setR] = useState(mesAnterior);
  const q = useQuery({ queryKey: ['compras-iva', sociedad?.id, r], queryFn: () => api<Fila[]>(`/compras/iva-compras?desde=${r.desde}&hasta=${r.hasta}`) });
  const t = (k: keyof Fila) => (q.data ?? []).reduce((a, f) => a + Number(f[k]), 0);
  const exportar = () => descargarCsv(`iva-compras-${sociedad?.codigo}-${r.desde}-a-${r.hasta}.csv`, [
    ['Fecha', 'Tipo', 'Letra', 'Número', 'Proveedor', 'CUIT', 'Neto gravado', 'IVA', 'Percepción IVA', 'Percepción IIBB', 'No gravado', 'Total'],
    ...(q.data ?? []).map((f) => [f.fecha, f.tipo, f.letra ?? '', f.numero, f.proveedor, f.cuit, csvNumero(f.neto), csvNumero(f.iva), csvNumero(f.percepcionIva), csvNumero(f.percepcionIibb), csvNumero(f.noGravado), csvNumero(f.total)]),
  ]);
  return (
    <>
      <Encabezado titulo="Libro IVA Compras" descripcion="Facturas recibidas del período en pesos; las notas de crédito restan. Es el crédito fiscal de la DDJJ de IVA." acciones={<Boton variante="secundario" onClick={exportar} disabled={!q.data?.length}>Descargar para el contador</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        <p className="ml-auto text-sm tabular-nums text-texto-suave">Neto {numero(t('neto'))} · IVA crédito {numero(t('iva'))} · Percepciones IVA {numero(t('percepcionIva'))}</p>
      </div>
      <Tabla filas={q.data ?? []} clave={(f) => f.id} vacio="No hay facturas en el período." columnas={[
        { titulo: 'Fecha', celda: (f) => fecha(f.fecha) },
        { titulo: 'Comprobante', celda: (f) => `${f.tipo} ${f.letra ?? ''} ${f.numero}` },
        { titulo: 'Proveedor', celda: (f) => <>{f.proveedor}<span className="block text-xs text-texto-suave">{f.cuit || 'Falta CUIT'}</span></> },
        { titulo: 'Neto', numerica: true, celda: (f) => numero(f.neto) },
        { titulo: 'IVA', numerica: true, celda: (f) => numero(f.iva) },
        { titulo: 'Percepciones', numerica: true, celda: (f) => numero(Number(f.percepcionIva) + Number(f.percepcionIibb)) },
        { titulo: 'Total', numerica: true, celda: (f) => numero(f.total) },
      ]} />
    </>
  );
}
