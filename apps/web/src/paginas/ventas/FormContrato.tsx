import { useMutation, useQuery } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Entrada, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { moneda as formatoMoneda } from '../../lib/formato';
import { ALICUOTAS_IVA, FRECUENCIAS, cantidadDeCuotas, ivaDe } from '../../lib/ventas';

interface Cliente { id: string; nombre: string; monedaFacturacion: string; activo: boolean }
interface Servicio { id: string; clienteId: string; descripcion: string; activo: boolean }

const NUEVO = '__nuevo__';
const mesActual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

/**
 * Contrato armado en la app: cliente (existente o nuevo), servicio (existente o nuevo), monto por cuota,
 * alícuota de IVA, meses de inicio y fin y frecuencia. Genera una cuota por cada mes que corresponda.
 */
export function FormContrato({ inicial, alListo }: { inicial?: { clienteId?: string; servicioId?: string }; alListo: (r: { cuotas: number }) => void }) {
  const clientes = useQuery({ queryKey: ['ventas-clientes'], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const servicios = useQuery({ queryKey: ['ventas-servicios'], queryFn: () => api<Servicio[]>('/ventas/servicios') });
  const [d, setD] = useState({
    clienteId: inicial?.clienteId ?? '',
    nombre: '',
    cuit: '',
    servicioId: inicial?.servicioId ?? '',
    descripcion: '',
    ordenCompra: '',
    moneda: 'USD',
    neto: '',
    alicuotaIva: '21',
    desde: mesActual(),
    hasta: `${Number(mesActual().slice(0, 4)) + 1}-${mesActual().slice(5, 7)}`,
    cadaMeses: '1',
  });
  const cambiar = (k: keyof typeof d) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  const clienteNuevo = d.clienteId === NUEVO;
  const delCliente = (servicios.data ?? []).filter((s) => s.clienteId === d.clienteId && s.activo);
  const servicioNuevo = clienteNuevo || d.servicioId === NUEVO || (!d.servicioId && delCliente.length === 0);
  const cuotas = useMemo(() => cantidadDeCuotas(d.desde, d.hasta, Number(d.cadaMeses)), [d.desde, d.hasta, d.cadaMeses]);
  const neto = Number(d.neto.replace(',', '.')) || 0;
  const { iva, total } = ivaDe(neto, Number(d.alicuotaIva));

  const m = useMutation({
    mutationFn: () =>
      api<{ cuotas: number }>('/ventas/contratos', {
        cuerpo: {
          ...(clienteNuevo ? { clienteNuevo: { nombre: d.nombre, identificacionFiscal: d.cuit || null } } : { clienteId: d.clienteId }),
          ...(servicioNuevo ? { descripcion: d.descripcion, ordenCompra: d.ordenCompra || null } : { servicioId: d.servicioId }),
          moneda: d.moneda,
          neto,
          alicuotaIva: Number(d.alicuotaIva),
          desde: d.desde,
          hasta: d.hasta,
          cadaMeses: Number(d.cadaMeses),
        },
      }),
    onSuccess: alListo,
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Cliente">
          <Selector value={d.clienteId} onChange={(e) => setD((x) => ({ ...x, clienteId: e.target.value, servicioId: '', moneda: clientes.data?.find((c) => c.id === e.target.value)?.monedaFacturacion ?? x.moneda }))} required>
            <option value="">Elegí el cliente</option>
            <option value={NUEVO}>+ Cliente nuevo</option>
            {(clientes.data ?? []).filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </Selector>
        </Campo>
        {clienteNuevo ? (
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Nombre del cliente"><Entrada value={d.nombre} onChange={cambiar('nombre')} required minLength={2} /></Campo>
            <Campo etiqueta="CUIT"><Entrada value={d.cuit} onChange={cambiar('cuit')} placeholder="30-12345678-9" /></Campo>
          </div>
        ) : (
          <Campo etiqueta="Servicio">
            <Selector value={servicioNuevo ? NUEVO : d.servicioId} onChange={cambiar('servicioId')} disabled={!d.clienteId}>
              {delCliente.length > 0 && <option value="">Elegí el servicio</option>}
              <option value={NUEVO}>+ Servicio nuevo</option>
              {delCliente.map((s) => <option key={s.id} value={s.id}>{s.descripcion}</option>)}
            </Selector>
          </Campo>
        )}
      </div>
      {servicioNuevo && (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Campo etiqueta="Descripción del servicio"><Entrada value={d.descripcion} onChange={cambiar('descripcion')} required minLength={2} placeholder="Ej.: Soporte Microsoft 365" /></Campo>
          <Campo etiqueta="Orden de compra (opcional)"><Entrada value={d.ordenCompra} onChange={cambiar('ordenCompra')} /></Campo>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo etiqueta="Moneda">
          <Selector value={d.moneda} onChange={cambiar('moneda')}><option value="USD">Dólares</option><option value="ARS">Pesos</option><option value="MXN">Pesos mexicanos</option></Selector>
        </Campo>
        <Campo etiqueta="Neto por cuota"><Entrada value={d.neto} onChange={cambiar('neto')} inputMode="decimal" required /></Campo>
        <Campo etiqueta="IVA">
          <Selector value={d.alicuotaIva} onChange={cambiar('alicuotaIva')}>{ALICUOTAS_IVA.map((a) => <option key={a} value={a}>{a === 0 ? 'Exento / 0 %' : `${String(a).replace('.', ',')} %`}</option>)}</Selector>
        </Campo>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Campo etiqueta="Primer mes"><Entrada type="month" value={d.desde} onChange={cambiar('desde')} required /></Campo>
        <Campo etiqueta="Último mes"><Entrada type="month" value={d.hasta} onChange={cambiar('hasta')} required /></Campo>
        <Campo etiqueta="Frecuencia">
          <Selector value={d.cadaMeses} onChange={cambiar('cadaMeses')}>{FRECUENCIAS.map((f) => <option key={f.meses} value={f.meses}>{f.nombre}</option>)}</Selector>
        </Campo>
      </div>
      <p className="rounded bg-superficie px-3 py-2 text-sm">
        {cuotas > 0 && neto > 0 ? (
          <>Se van a crear <b>{cuotas} cuotas</b> de {formatoMoneda(total, d.moneda)} (neto {formatoMoneda(neto, d.moneda)} + IVA {formatoMoneda(iva, d.moneda)}). Total del contrato: <b>{formatoMoneda(total * cuotas, d.moneda)}</b>.</>
        ) : cuotas === 0 ? (
          'El último mes tiene que ser igual o posterior al primero.'
        ) : (
          'Cargá el monto neto de cada cuota.'
        )}
      </p>
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="flex justify-end">
        <Boton type="submit" ocupado={m.isPending} disabled={!cuotas || !neto}>Crear {cuotas > 0 ? `${cuotas} cuotas` : 'contrato'}</Boton>
      </div>
    </form>
  );
}
