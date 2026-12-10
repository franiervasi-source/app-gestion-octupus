import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Campo, Encabezado, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';
import type { Cliente } from '../../lib/ventas';

interface Movimiento { id: string; fecha: string; tipo: string; referencia: string; detalle: string; debe: number; haber: number; saldo: number }

export function CuentaCorriente() {
  const [params, setParams] = useSearchParams();
  const clienteId = params.get('cliente') ?? '';
  const clientes = useQuery({ queryKey: ['ventas-clientes'], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const cc = useQuery({ queryKey: ['ventas-cc', clienteId], enabled: !!clienteId, queryFn: () => api<{ movimientos: Movimiento[]; saldo: number }>(`/ventas/cuenta-corriente/${clienteId}`) });
  return (
    <>
      <Encabezado titulo="Cuenta corriente" descripcion="Todos los movimientos de un cliente en pesos: facturas y notas de débito suman, cobros (con retenciones) y notas de crédito restan." />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="w-72">
          <Campo etiqueta="Cliente">
            <Selector value={clienteId} onChange={(e) => setParams(e.target.value ? { cliente: e.target.value } : {})}>
              <option value="">Elegí un cliente</option>
              {clientes.data?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </Selector>
          </Campo>
        </div>
        {cc.data && (
          <p className="text-right">
            <span className="block text-sm text-texto-suave">Saldo</span>
            <span className={`text-2xl font-semibold tabular-nums ${cc.data.saldo > 1 ? 'text-texto' : cc.data.saldo < -1 ? 'text-atencion' : 'text-positivo'}`}>$ {numero(cc.data.saldo)}</span>
          </p>
        )}
      </div>
      {clienteId && (
        <Tabla
          filas={cc.data?.movimientos ?? []}
          clave={(m) => m.id}
          vacio="Este cliente no tiene movimientos."
          columnas={[
            { titulo: 'Fecha', celda: (m) => fecha(m.fecha) },
            { titulo: 'Movimiento', celda: (m) => m.tipo },
            { titulo: 'Número', celda: (m) => m.referencia },
            { titulo: 'Detalle', celda: (m) => <span className="text-texto-suave">{m.detalle}</span> },
            { titulo: 'Debe', numerica: true, celda: (m) => (m.debe ? numero(m.debe) : '') },
            { titulo: 'Haber', numerica: true, celda: (m) => (m.haber ? numero(m.haber) : '') },
            { titulo: 'Saldo', numerica: true, celda: (m) => numero(m.saldo) },
          ]}
        />
      )}
    </>
  );
}
