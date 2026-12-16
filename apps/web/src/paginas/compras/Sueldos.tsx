import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarraFiltros, FiltroOpciones, useFiltros } from '../../componentes/Filtros';
import { Encabezado, Insignia, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Proveedor } from './Compras';
import type { FacturaCompra } from './FacturasRecibidas';

interface Orden { id: string; proveedorId: string; proveedor: string; numero: string | null; fecha: string; pagado: string; retGanancias: string; retIva: string; retIibb: string; retSuss: string; historico: boolean; anulado: boolean; aplicaciones: { numero: string; importe: string }[] }
interface Fila { id: string; fecha: string; proveedorId: string; proveedor: string; clase: 'Factura' | 'Nota de crédito' | 'Nota de débito' | 'Orden de pago'; numero: string; detalle: string; debe: number; haber: number; historico: boolean; anulado: boolean }
const CLASE: Record<string, Fila['clase']> = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' };

/**
 * Sueldos, cargas sociales y retenciones de Ganancias: los proveedores marcados "de sueldos", como en APPLYSYS
 * (SUELDOSPQ, CARGAS SOCIALES PQ, AFIP RET GCIAS PQ). Son proveedores comunes; esta pestaña los junta.
 */
export function Sueldos() {
  const { sociedad } = useSesion();
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const facs = useQuery({ queryKey: ['compras-facturas', sociedad?.id], queryFn: () => api<FacturaCompra[]>('/compras/facturas') });
  const pgs = useQuery({ queryKey: ['compras-pagos', sociedad?.id], queryFn: () => api<Orden[]>('/compras/pagos') });
  const deSueldos = (provs.data ?? []).filter((p) => p.sueldos).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const ids = new Set(deSueldos.map((p) => p.id));
  const saldos = useQueries({ queries: deSueldos.map((p) => ({ queryKey: ['compras-cc', p.id], queryFn: () => api<{ saldo: number }>(`/compras/cuenta-corriente/${p.id}`) })) });
  const f = useFiltros({ periodo: 'anio' });
  const [prov, setProv] = useState('');
  const [clase, setClase] = useState('');

  const ret = (o: Orden) => Number(o.retGanancias) + Number(o.retIva) + Number(o.retIibb) + Number(o.retSuss);
  const filas: Fila[] = [
    ...(facs.data ?? []).filter((x) => ids.has(x.proveedorId) && !x.numero.startsWith('SALDO')).map((x) => ({ id: x.id, fecha: x.fecha, proveedorId: x.proveedorId, proveedor: x.proveedor, clase: CLASE[x.tipo], numero: `${x.letra ?? ''} ${x.numero}`.trim(), detalle: x.detalle ?? '', debe: x.tipo === 'NC' ? Number(x.totalLocal) : 0, haber: x.tipo === 'NC' ? 0 : Number(x.totalLocal), historico: x.historico, anulado: x.anulado })),
    ...(pgs.data ?? []).filter((o) => ids.has(o.proveedorId)).map((o) => ({ id: o.id, fecha: o.fecha, proveedorId: o.proveedorId, proveedor: o.proveedor, clase: 'Orden de pago' as const, numero: o.numero ?? '', detalle: o.aplicaciones.map((a) => a.numero).join(', '), debe: Number(o.pagado) + ret(o), haber: 0, historico: o.historico, anulado: o.anulado })),
  ]
    .filter((x) => (!prov || x.proveedorId === prov) && (!clase || x.clase === clase) && f.pasa(x.fecha, x.proveedor, x.numero, x.detalle))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.proveedor.localeCompare(b.proveedor));
  const vivas = filas.filter((x) => !x.anulado);

  return (
    <>
      <Encabezado titulo="Sueldos" descripcion="Sueldos, cargas sociales y retenciones de Ganancias. Funcionan como proveedores, igual que en APPLYSYS: el Billing Report o la factura de AFIP es la deuda y la orden de pago la cancela. También están en Proveedores y en Órdenes de pago." />
      {deSueldos.length === 0 && !provs.isLoading ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">
          No hay proveedores de sueldos. En <Link to="/compras/proveedores" className="text-tinta hover:underline">Proveedores</Link>, abrí el proveedor y marcá “Es de sueldos”.
        </div>
      ) : (
        <>
          <ul className="mb-6 grid gap-3 sm:grid-cols-3">
            {deSueldos.map((p, i) => (
              <li key={p.id} className="rounded-lg border border-linea bg-white p-4">
                <p className="text-sm text-texto-suave">{p.nombre}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{saldos[i]?.data ? `$ ${numero(saldos[i].data!.saldo)}` : '…'}</p>
                <p className="mt-1 flex items-center justify-between text-[13px] text-texto-suave">
                  <span>a pagar</span>
                  <Link to={`/compras/cuenta-corriente?proveedor=${p.id}`} className="text-tinta hover:underline">Cuenta corriente</Link>
                </p>
              </li>
            ))}
          </ul>
          <BarraFiltros f={f} placeholder="Número, detalle o factura que cancela" resultado={`${vivas.length} comprobantes · deuda $ ${numero(vivas.reduce((a, x) => a + x.haber, 0))} · pagado $ ${numero(vivas.reduce((a, x) => a + x.debe, 0))}`}>
            <FiltroOpciones etiqueta="Proveedor" valor={prov} alCambiar={setProv} todas="Los tres" opciones={deSueldos.map((p) => [p.id, p.nombre])} />
            <FiltroOpciones etiqueta="Tipo" valor={clase} alCambiar={setClase} todas="Facturas y órdenes" opciones={[['Factura', 'Facturas y Billing Reports'], ['Nota de crédito', 'Notas de crédito'], ['Orden de pago', 'Órdenes de pago']]} />
          </BarraFiltros>
          <Tabla
            filas={filas}
            clave={(x) => x.id}
            vacio="No hay comprobantes en esas fechas."
            columnas={[
              { titulo: 'Fecha', celda: (x) => fecha(x.fecha) },
              { titulo: 'Proveedor', celda: (x) => x.proveedor },
              { titulo: 'Comprobante', celda: (x) => <><span className="tabular-nums">{x.clase} {x.numero}</span>{x.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}{x.anulado && <span className="ml-2"><Insignia>Anulado</Insignia></span>}</> },
              { titulo: 'Detalle', celda: (x) => <span className="line-clamp-1 max-w-xs text-texto-suave">{x.detalle}</span> },
              { titulo: 'Deuda', numerica: true, celda: (x) => (x.haber ? numero(x.haber) : '') },
              { titulo: 'Pagado', numerica: true, celda: (x) => (x.debe ? numero(x.debe) : '') },
            ]}
          />
        </>
      )}
    </>
  );
}
