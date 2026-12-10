import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Campo, Encabezado, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Proveedor } from './Compras';

interface Mov { id: string; fecha: string; tipo: string; referencia: string; debe: number; haber: number; saldo: number }

export function CuentaCorrienteProveedor() {
  const { sociedad } = useSesion();
  const [p, setP] = useSearchParams();
  const id = p.get('proveedor') ?? '';
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const cc = useQuery({ queryKey: ['compras-cc', id], enabled: !!id, queryFn: () => api<{ movimientos: Mov[]; saldo: number }>(`/compras/cuenta-corriente/${id}`) });
  return (
    <>
      <Encabezado titulo="Cuenta corriente de proveedores" descripcion="Facturas que nos hicieron (suman lo que debemos) y pagos con sus retenciones (restan)." />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-72"><Campo etiqueta="Proveedor"><Selector value={id} onChange={(e) => setP(e.target.value ? { proveedor: e.target.value } : {})}><option value="">Elegí un proveedor</option>{provs.data?.sort((a, b) => a.nombre.localeCompare(b.nombre)).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</Selector></Campo></div>
        {cc.data && <p className="text-right"><span className="block text-sm text-texto-suave">Le debemos</span><span className="text-2xl font-semibold tabular-nums">$ {numero(cc.data.saldo)}</span></p>}
      </div>
      {id && (
        <Tabla
          filas={cc.data?.movimientos ?? []}
          clave={(m) => m.id}
          vacio="Sin movimientos."
          columnas={[
            { titulo: 'Fecha', celda: (m) => fecha(m.fecha) },
            { titulo: 'Movimiento', celda: (m) => m.tipo },
            { titulo: 'Número', celda: (m) => m.referencia },
            { titulo: 'Pagado', numerica: true, celda: (m) => (m.debe ? numero(m.debe) : '') },
            { titulo: 'Facturado', numerica: true, celda: (m) => (m.haber ? numero(m.haber) : '') },
            { titulo: 'Saldo', numerica: true, celda: (m) => numero(m.saldo) },
          ]}
        />
      )}
    </>
  );
}
