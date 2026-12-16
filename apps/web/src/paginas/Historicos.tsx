import { useQuery } from '@tanstack/react-query';
import { ReactNode, useMemo, useState } from 'react';
import { Campo, Encabezado, Entrada, Tabla } from '../componentes/ui';
import { api } from '../lib/api';
import { fecha, numero } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import type { Comprobante } from '../lib/ventas';
import type { FacturaCompra } from './compras/FacturasRecibidas';

/**
 * Comprobantes de 2026 copiados de APPLYSYS, para ver acá lo mismo que allá.
 * Son de solo lectura: si algo está mal se corrige en APPLYSYS y se vuelve a copiar.
 */

interface Recibo { id: string; cliente: string; numero: string | null; fecha: string; recibido: string; retIva: string; retGanancias: string; retSuss: string; retIibb: string; historico: boolean; aplicaciones: { numero: string; importe: string }[] }
interface Orden { id: string; proveedor: string; numero: string | null; fecha: string; pagado: string; retGanancias: string; retIva: string; retIibb: string; retSuss: string; historico: boolean; aplicaciones: { numero: string; importe: string }[] }

const TIPOS: Record<string, string> = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' };
const signo = (tipo: string) => (tipo === 'NC' ? -1 : 1);
const sumaRet = (x: { retIva: string; retGanancias: string; retSuss: string; retIibb: string }) => Number(x.retIva) + Number(x.retGanancias) + Number(x.retSuss) + Number(x.retIibb);

function useFiltro() {
  const [f, setF] = useState({ texto: '', desde: '2026-01-01', hasta: '2026-12-31' });
  const pasa = (fechaIso: string, ...campos: (string | null | undefined)[]) => {
    if (fechaIso < f.desde || fechaIso > f.hasta) return false;
    const t = f.texto.trim().toLowerCase();
    return !t || campos.some((c) => (c ?? '').toLowerCase().includes(t));
  };
  const barra = (quien: string) => (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="col-span-2"><Campo etiqueta="Buscar"><Entrada placeholder={`${quien} o número`} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo></div>
      <Campo etiqueta="Desde"><Entrada type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
      <Campo etiqueta="Hasta"><Entrada type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
    </div>
  );
  return { pasa, barra };
}

function Selector2<K extends string>({ opciones, valor, alCambiar }: { opciones: Record<K, string>; valor: K; alCambiar: (k: K) => void }) {
  return (
    <div role="tablist" className="mb-4 inline-flex rounded border border-linea p-0.5 text-sm">
      {(Object.keys(opciones) as K[]).map((k) => (
        <button key={k} role="tab" aria-selected={valor === k} type="button" onClick={() => alCambiar(k)} className={`rounded px-4 py-1.5 ${valor === k ? 'bg-tinta text-white' : 'text-texto-suave hover:text-texto'}`}>{opciones[k]}</button>
      ))}
    </div>
  );
}

function Totales({ cantidad, items }: { cantidad: number; items: [string, number][] }) {
  return (
    <p className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums text-texto-suave">
      <span>{cantidad} comprobantes</span>
      {items.map(([t, v]) => <span key={t}>{t} <b className="text-texto">$ {numero(v)}</b></span>)}
    </p>
  );
}

const Cargando = ({ cargando, children }: { cargando: boolean; children: ReactNode }) => (cargando ? <p className="text-texto-suave">Cargando…</p> : <>{children}</>);

export function HistoricosVentas() {
  const [vista, setVista] = useState<'facturas' | 'recibos'>('facturas');
  const comps = useQuery({ queryKey: ['ventas-comprobantes'], queryFn: () => api<Comprobante[]>('/ventas/comprobantes') });
  const cobros = useQuery({ queryKey: ['ventas-cobros'], queryFn: () => api<Recibo[]>('/ventas/cobros') });
  const { pasa, barra } = useFiltro();
  const facturas = useMemo(() => (comps.data ?? []).filter((c) => c.historico && !c.numero.startsWith('SALDO')).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.numero.localeCompare(b.numero)), [comps.data]);
  const recibos = useMemo(() => (cobros.data ?? []).filter((c) => c.historico).sort((a, b) => a.fecha.localeCompare(b.fecha)), [cobros.data]);
  const fs = facturas.filter((c) => pasa(c.fecha, c.cliente, c.numero));
  const rs = recibos.filter((c) => pasa(c.fecha, c.cliente, c.numero));
  return (
    <>
      <Encabezado titulo="Históricos de APPLYSYS" descripcion="Las facturas que emitimos y los recibos de cobro de 2026 tal como están en APPLYSYS. Son de solo consulta: se corrigen en APPLYSYS y se vuelven a copiar." />
      <Selector2 opciones={{ facturas: `Facturas emitidas (${facturas.length})`, recibos: `Recibos (${recibos.length})` }} valor={vista} alCambiar={setVista} />
      {barra('Cliente')}
      {vista === 'facturas' ? (
        <Cargando cargando={comps.isLoading}>
          <Totales cantidad={fs.length} items={[['Neto', fs.reduce((a, c) => a + signo(c.tipo) * Number(c.neto) * Number(c.tipoCambio || 1), 0)], ['Total', fs.reduce((a, c) => a + signo(c.tipo) * Number(c.totalLocal), 0)]]} />
          <Tabla
            filas={fs}
            clave={(c) => c.id}
            vacio="No hay facturas históricas en esas fechas."
            columnas={[
              { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
              { titulo: 'Comprobante', celda: (c) => <span className="tabular-nums">{TIPOS[c.tipo]} {c.letra} {c.numero}</span> },
              { titulo: 'Cliente', celda: (c) => c.cliente },
              { titulo: 'Detalle', celda: (c) => <span className="line-clamp-1 max-w-xs text-texto-suave">{c.detalle}</span> },
              { titulo: 'Neto', numerica: true, celda: (c) => numero(signo(c.tipo) * Number(c.neto) * Number(c.tipoCambio || 1)) },
              { titulo: 'IVA', numerica: true, celda: (c) => numero(signo(c.tipo) * Number(c.iva) * Number(c.tipoCambio || 1)) },
              { titulo: 'Total', numerica: true, celda: (c) => numero(signo(c.tipo) * Number(c.totalLocal)) },
              { titulo: 'Saldo', numerica: true, celda: (c) => (c.saldo && Number(c.saldo) ? numero(c.saldo) : '') },
            ]}
          />
        </Cargando>
      ) : (
        <Cargando cargando={cobros.isLoading}>
          <Totales cantidad={rs.length} items={[['Recibido', rs.reduce((a, c) => a + Number(c.recibido), 0)], ['Retenciones', rs.reduce((a, c) => a + sumaRet(c), 0)]]} />
          <Tabla
            filas={rs}
            clave={(c) => c.id}
            vacio="No hay recibos históricos en esas fechas."
            columnas={[
              { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
              { titulo: 'Recibo', celda: (c) => <span className="tabular-nums">{c.numero}</span> },
              { titulo: 'Cliente', celda: (c) => c.cliente },
              { titulo: 'Recibido', numerica: true, celda: (c) => numero(c.recibido) },
              { titulo: 'Retenciones', numerica: true, celda: (c) => (sumaRet(c) ? numero(sumaRet(c)) : '') },
              { titulo: 'Total', numerica: true, celda: (c) => numero(Number(c.recibido) + sumaRet(c)) },
              { titulo: 'Cancela', celda: (c) => <span className="text-texto-suave">{c.aplicaciones.map((a) => a.numero).join(', ')}</span> },
            ]}
          />
        </Cargando>
      )}
    </>
  );
}

export function HistoricosCompras() {
  const { sociedad } = useSesion();
  const [vista, setVista] = useState<'facturas' | 'ordenes'>('facturas');
  const facs = useQuery({ queryKey: ['compras-facturas', sociedad?.id], queryFn: () => api<FacturaCompra[]>('/compras/facturas') });
  const pgs = useQuery({ queryKey: ['compras-pagos', sociedad?.id], queryFn: () => api<Orden[]>('/compras/pagos') });
  const { pasa, barra } = useFiltro();
  const facturas = useMemo(() => (facs.data ?? []).filter((f) => f.historico && !f.numero.startsWith('SALDO')).sort((a, b) => a.fecha.localeCompare(b.fecha)), [facs.data]);
  const ordenes = useMemo(() => (pgs.data ?? []).filter((p) => p.historico).sort((a, b) => a.fecha.localeCompare(b.fecha)), [pgs.data]);
  const fs = facturas.filter((f) => pasa(f.fecha, f.proveedor, f.numero));
  const os = ordenes.filter((p) => pasa(p.fecha, p.proveedor, p.numero));
  return (
    <>
      <Encabezado titulo="Históricos de APPLYSYS" descripcion="Las facturas de compra y las órdenes de pago de 2026 tal como están en APPLYSYS. Son de solo consulta: se corrigen en APPLYSYS y se vuelven a copiar." />
      <Selector2 opciones={{ facturas: `Facturas de compra (${facturas.length})`, ordenes: `Órdenes de pago (${ordenes.length})` }} valor={vista} alCambiar={setVista} />
      {barra('Proveedor')}
      {vista === 'facturas' ? (
        <Cargando cargando={facs.isLoading}>
          <Totales cantidad={fs.length} items={[['Total', fs.reduce((a, f) => a + signo(f.tipo) * Number(f.totalLocal), 0)]]} />
          <Tabla
            filas={fs}
            clave={(f) => f.id}
            vacio="No hay facturas de compra históricas en esas fechas."
            columnas={[
              { titulo: 'Fecha', celda: (f) => fecha(f.fecha) },
              { titulo: 'Comprobante', celda: (f) => <span className="tabular-nums">{TIPOS[f.tipo]} {f.letra} {f.numero}</span> },
              { titulo: 'Proveedor', celda: (f) => f.proveedor },
              { titulo: 'Detalle', celda: (f) => <span className="line-clamp-1 max-w-xs text-texto-suave">{f.detalle}</span> },
              { titulo: 'Neto', numerica: true, celda: (f) => numero(signo(f.tipo) * Number(f.neto)) },
              { titulo: 'IVA', numerica: true, celda: (f) => numero(signo(f.tipo) * Number(f.iva)) },
              { titulo: 'Total', numerica: true, celda: (f) => numero(signo(f.tipo) * Number(f.totalLocal)) },
              { titulo: 'Saldo', numerica: true, celda: (f) => (f.saldo && Number(f.saldo) ? numero(f.saldo) : '') },
            ]}
          />
        </Cargando>
      ) : (
        <Cargando cargando={pgs.isLoading}>
          <Totales cantidad={os.length} items={[['Pagado', os.reduce((a, p) => a + Number(p.pagado), 0)], ['Retenciones', os.reduce((a, p) => a + sumaRet(p), 0)]]} />
          <Tabla
            filas={os}
            clave={(p) => p.id}
            vacio="No hay órdenes de pago históricas en esas fechas."
            columnas={[
              { titulo: 'Emisión', celda: (p) => fecha(p.fecha) },
              { titulo: 'Orden de pago', celda: (p) => <span className="tabular-nums">{p.numero}</span> },
              { titulo: 'Proveedor', celda: (p) => p.proveedor },
              { titulo: 'Pagado', numerica: true, celda: (p) => numero(p.pagado) },
              { titulo: 'Retenciones', numerica: true, celda: (p) => (sumaRet(p) ? numero(sumaRet(p)) : '') },
              { titulo: 'Total', numerica: true, celda: (p) => numero(Number(p.pagado) + sumaRet(p)) },
              { titulo: 'Cancela', celda: (p) => <span className="text-texto-suave">{p.aplicaciones.map((a) => a.numero).join(', ')}</span> },
            ]}
          />
        </Cargando>
      )}
    </>
  );
}
