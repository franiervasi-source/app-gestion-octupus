import { useMutation, useQuery } from '@tanstack/react-query';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Entrada, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { hoyIso, moneda as fmtMoneda } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { type Cliente, type Comprobante, leyendaTipoCambio, propuestaFce } from '../../lib/ventas';

export interface Inicial {
  clienteId?: string;
  tipo?: 'FC' | 'NC' | 'ND';
  aplicaA?: string;
  cuotas?: string[];
  neto?: string;
  iva?: string;
  moneda?: string;
  detalle?: string;
}

/** Alta de factura, nota de crédito o nota de débito (emitida en ARCA o en el sistema anterior). */
export function FormComprobante({ inicial = {}, alListo }: { inicial?: Inicial; alListo: () => void }) {
  const { sociedades } = useSesion();
  const clientes = useQuery({ queryKey: ['ventas-clientes'], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const comps = useQuery({ queryKey: ['ventas-comprobantes'], queryFn: () => api<Comprobante[]>('/ventas/comprobantes') });
  const [d, setD] = useState({ clienteId: inicial.clienteId ?? '', tipo: inicial.tipo ?? 'FC', letra: 'A', numero: '', fecha: hoyIso(), vencimiento: '', moneda: inicial.moneda ?? 'USD', tipoCambio: '', neto: inicial.neto ?? '', iva: inicial.iva ?? '', detalle: inicial.detalle ?? '', ordenCompra: '', aplicaA: inicial.aplicaA ?? '', cae: '' });
  const [fce, setFce] = useState<boolean | null>(null); // null: lo que propone la app
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const cliente = clientes.data?.find((c) => c.id === d.clienteId);
  const soc = sociedades.find((s) => s.id === cliente?.sociedadId);
  const local = soc?.monedaFuncional ?? 'ARS';
  const extranjera = d.moneda !== local;

  useEffect(() => {
    if (cliente && !inicial.moneda) setD((v) => ({ ...v, moneda: cliente.monedaFacturacion }));
  }, [cliente, inicial.moneda]);

  // Propone el tipo de cambio BNA vendedor del día anterior a la emisión (criterio habitual en facturas en dólares).
  const tc = useQuery({
    queryKey: ['tc-vigente', d.moneda, local, d.fecha],
    enabled: extranjera && /^\d{4}-\d{2}-\d{2}$/.test(d.fecha),
    queryFn: () => {
      const f = new Date(`${d.fecha}T12:00:00Z`);
      f.setUTCDate(f.getUTCDate() - 1);
      return api<{ valor: string; fecha: string } | null>(`/tipo-cambio/vigente?moneda=${d.moneda}&monedaBase=${local}&tipo=${local === 'MXN' ? 'DOF' : 'BNA_VENDEDOR'}&fecha=${f.toISOString().slice(0, 10)}`);
    },
  });
  useEffect(() => {
    if (tc.data && !d.tipoCambio) setD((v) => ({ ...v, tipoCambio: String(Number(tc.data!.valor)) }));
  }, [tc.data, d.tipoCambio]);

  const facturasCliente = useMemo(() => (comps.data ?? []).filter((c) => c.clienteId === d.clienteId && c.tipo === 'FC' && !c.anulado), [comps.data, d.clienteId]);
  const total = (Number(d.neto) || 0) + (Number(d.iva) || 0);
  const totalLocal = extranjera ? total * (Number(d.tipoCambio) || 0) : total;
  const propuesta = propuestaFce(cliente, totalLocal, d.fecha);
  const esFce = local === 'ARS' && d.letra === 'A' && (fce ?? propuesta.fce);
  // La leyenda del tipo de cambio va en la factura, como en las de Octupus
  const leyenda = extranjera && local === 'ARS' && tc.data && Number(d.tipoCambio) === Number(tc.data.valor) ? leyendaTipoCambio(Number(d.tipoCambio), tc.data.fecha) : '';

  const m = useMutation({
    mutationFn: () =>
      api('/ventas/comprobantes', {
        cuerpo: { ...d, fce: esFce, detalle: [d.detalle, leyenda && !d.detalle.includes('TC BNA') ? leyenda : ''].filter(Boolean).join(' · ') || null, tipoCambio: extranjera ? Number(d.tipoCambio) : 1, neto: Number(d.neto), iva: Number(d.iva || 0), vencimiento: d.vencimiento || null, aplicaA: d.tipo === 'FC' ? null : d.aplicaA || null, letra: d.letra || null, cuotas: d.tipo === 'FC' ? (inicial.cuotas ?? []) : [] },
      }),
    onSuccess: alListo,
  });

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2">
          <Campo etiqueta="Cliente">
            <Selector {...set('clienteId')} required>
              <option value="">Elegí un cliente</option>
              {clientes.data?.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </Selector>
          </Campo>
        </div>
        <Campo etiqueta="Tipo">
          <Selector {...set('tipo')}><option value="FC">Factura</option><option value="NC">Nota de crédito</option><option value="ND">Nota de débito</option></Selector>
        </Campo>
        <Campo etiqueta="Letra"><Selector {...set('letra')}><option>A</option><option>B</option><option>E</option><option value="">—</option></Selector></Campo>
        <Campo etiqueta="Número" ayuda="Punto de venta y número"><Entrada {...set('numero')} placeholder="0007-00000262" required /></Campo>
        <Campo etiqueta="Fecha"><Entrada type="date" {...set('fecha')} required /></Campo>
        <Campo etiqueta="Vencimiento" ayuda={cliente ? `Vacío: ${cliente.plazoPagoDias} días` : undefined}><Entrada type="date" {...set('vencimiento')} /></Campo>
        <Campo etiqueta="Moneda"><Selector {...set('moneda')}><option>USD</option><option>ARS</option><option>MXN</option><option>COP</option></Selector></Campo>
      </div>
      {d.tipo !== 'FC' && (
        <Campo etiqueta="Ajusta a la factura">
          <Selector {...set('aplicaA')} required>
            <option value="">Elegí la factura</option>
            {facturasCliente.map((f) => <option key={f.id} value={f.id}>{f.numero} · {f.fecha}</option>)}
          </Selector>
        </Campo>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Campo etiqueta={`Neto (${d.moneda})`}><Entrada inputMode="decimal" {...set('neto')} required /></Campo>
        <Campo etiqueta={`IVA (${d.moneda})`}><Entrada inputMode="decimal" {...set('iva')} /></Campo>
        {extranjera && <Campo etiqueta={`Tipo de cambio ${d.moneda}/${local}`} ayuda={tc.data ? `BNA del ${tc.data.fecha}` : 'Sin cotización cargada'}><Entrada inputMode="decimal" {...set('tipoCambio')} required /></Campo>}
        <div className="self-end pb-2 text-sm">
          <span className="text-texto-suave">Total </span>
          <span className="font-medium tabular-nums">{fmtMoneda(total, d.moneda)}</span>
          {extranjera && Number(d.tipoCambio) > 0 && <span className="block text-texto-suave tabular-nums">{fmtMoneda(total * Number(d.tipoCambio), local)}</span>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><Campo etiqueta="Detalle"><Entrada {...set('detalle')} /></Campo></div>
        <Campo etiqueta="Orden de compra"><Entrada {...set('ordenCompra')} /></Campo>
      </div>
      {local === 'ARS' && d.letra === 'A' && cliente && (
        <div className="rounded border border-linea p-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={esFce} onChange={(e) => setFce(e.target.checked)} /> Factura de Crédito Electrónica MiPyME</label>
          <p className="mt-1 text-xs text-texto-suave">{fce === null ? `Propuesta: ${propuesta.motivo}` : fce === propuesta.fce ? propuesta.motivo : `Cambiado a mano. La app proponía ${propuesta.fce ? 'FCE' : 'factura común'}: ${propuesta.motivo}`}</p>
        </div>
      )}
      {leyenda && <p className="text-xs text-texto-suave">Se agrega al detalle: <span className="font-mono">{leyenda}</span></p>}
      <Campo etiqueta="CAE" ayuda="Código de autorización de ARCA (opcional)"><Entrada {...set('cae')} /></Campo>
      {!!inicial.cuotas?.length && d.tipo === 'FC' && <p className="text-sm text-texto-suave">La factura queda asignada a la cuota del plan desde la que la cargaste.</p>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar comprobante</Boton></div>
    </form>
  );
}
