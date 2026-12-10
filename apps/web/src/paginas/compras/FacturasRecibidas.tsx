import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, hoyIso, moneda, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { ESTADO_FACTURA, type EstadoFactura } from '../../lib/ventas';
import type { Cuenta } from '../contabilidad/Contabilidad';
import type { Proveedor } from './Compras';

export interface FacturaCompra { id: string; proveedorId: string; proveedor: string; tipo: 'FC' | 'NC' | 'ND'; letra: string | null; numero: string; fecha: string; vencimiento: string | null; moneda: string; tipoCambio: string; neto: string; iva: string; percepcionIva: string; percepcionIibb: string; noGravado: string; total: string; totalLocal: string; detalle: string | null; anulado: boolean; saldo: string | null; estado: EstadoFactura | null }
const TIPOS = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' } as const;
// Del lado de compras, "a cobrar" significa "a pagar"
const estadoCompra = (e: EstadoFactura) => (e === 'a_cobrar' ? 'A pagar' : e === 'saldada' ? 'Pagada' : e === 'saldo_pendiente' ? 'Pago parcial' : ESTADO_FACTURA[e].texto);

export function FacturasRecibidas() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['compras-facturas', sociedad?.id], queryFn: () => api<FacturaCompra[]>('/compras/facturas') });
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<FacturaCompra | null>(null);
  const [f, setF] = useState({ q: '', estado: '' });
  const filas = (q.data ?? []).filter((x) => (!f.estado || x.estado === f.estado) && (!f.q || `${x.proveedor} ${x.numero} ${x.detalle ?? ''}`.toLowerCase().includes(f.q.toLowerCase())));
  const aPagar = (q.data ?? []).filter((x) => x.estado === 'a_cobrar' || x.estado === 'vencida' || x.estado === 'saldo_pendiente').reduce((a, x) => a + Number(x.saldo ?? 0), 0);
  const vencido = (q.data ?? []).filter((x) => x.estado === 'vencida').reduce((a, x) => a + Number(x.saldo ?? 0), 0);
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('compras') || String(x.queryKey[0]).startsWith('conta') });
  const anular = useMutation({ mutationFn: (id: string) => api(`/compras/facturas/${id}/anular`, { cuerpo: {} }), onSuccess: () => { refrescar(); setVer(null); } });
  return (
    <>
      <Encabezado titulo="Facturas recibidas" descripcion="Facturas de proveedores con su saldo. Se contabilizan solas: gasto, IVA crédito y percepciones contra Proveedores." acciones={puede('compras:editar') && <Boton onClick={() => setNueva(true)}>Cargar factura</Boton>} />
      <dl className="mb-5 grid grid-cols-2 gap-3 sm:w-1/2">
        <div className="rounded-lg border border-linea bg-white px-4 py-3"><dt className="text-xs text-texto-suave">A pagar</dt><dd className="text-xl font-semibold tabular-nums">$ {numero(aPagar, 0)}</dd></div>
        <div className="rounded-lg border border-linea bg-white px-4 py-3"><dt className="text-xs text-texto-suave">Vencido</dt><dd className={`text-xl font-semibold tabular-nums ${vencido > 0 ? 'text-negativo' : ''}`}>$ {numero(vencido, 0)}</dd></div>
      </dl>
      <div className="mb-3 flex flex-wrap gap-3">
        <div className="w-64"><Campo etiqueta="Buscar"><Entrada value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Proveedor, número o detalle" /></Campo></div>
        <div className="w-48"><Campo etiqueta="Estado"><Selector value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}><option value="">Todos</option><option value="a_cobrar">A pagar</option><option value="vencida">Vencida</option><option value="saldo_pendiente">Pago parcial</option><option value="saldada">Pagada</option></Selector></Campo></div>
      </div>
      <Tabla
        filas={filas}
        clave={(x) => x.id}
        alClicFila={setVer}
        vacio="No hay facturas cargadas."
        columnas={[
          { titulo: 'Fecha', celda: (x) => fecha(x.fecha) },
          { titulo: 'Comprobante', celda: (x) => <span className="tabular-nums">{x.tipo} {x.letra} {x.numero}</span> },
          { titulo: 'Proveedor', celda: (x) => x.proveedor },
          { titulo: 'Total', numerica: true, celda: (x) => moneda(x.total, x.moneda) },
          { titulo: 'Vence', celda: (x) => fecha(x.vencimiento) },
          { titulo: 'Saldo', numerica: true, celda: (x) => (x.saldo !== null ? numero(x.saldo) : '') },
          { titulo: 'Estado', celda: (x) => (x.anulado ? <Insignia>Anulada</Insignia> : x.estado && <Insignia tono={ESTADO_FACTURA[x.estado].tono}>{estadoCompra(x.estado)}</Insignia>) },
        ]}
      />
      <Dialogo abierto={nueva} titulo="Cargar factura recibida" alCerrar={() => setNueva(false)} ancho="max-w-3xl">
        <FormFacturaCompra alListo={() => { refrescar(); setNueva(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `${TIPOS[ver.tipo]} ${ver.letra ?? ''} ${ver.numero}` : ''} alCerrar={() => setVer(null)}>
        {ver && (
          <div className="space-y-4 text-sm">
            {anular.isError && <Aviso tipo="error">{mensajeDeError(anular.error)}</Aviso>}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
              <div><dt className="text-texto-suave">Proveedor</dt><dd>{ver.proveedor}</dd></div>
              <div><dt className="text-texto-suave">Fecha / vencimiento</dt><dd>{fecha(ver.fecha)} · {fecha(ver.vencimiento)}</dd></div>
              <div><dt className="text-texto-suave">Neto</dt><dd className="tabular-nums">{numero(ver.neto)}</dd></div>
              <div><dt className="text-texto-suave">IVA</dt><dd className="tabular-nums">{numero(ver.iva)}</dd></div>
              <div><dt className="text-texto-suave">Percepciones IVA / IIBB</dt><dd className="tabular-nums">{numero(ver.percepcionIva)} / {numero(ver.percepcionIibb)}</dd></div>
              <div><dt className="text-texto-suave">Total</dt><dd className="font-medium tabular-nums">{moneda(ver.total, ver.moneda)}</dd></div>
              {ver.detalle && <div className="col-span-2"><dt className="text-texto-suave">Detalle</dt><dd>{ver.detalle}</dd></div>}
            </dl>
            {puede('compras:aprobar') && !ver.anulado && <div className="flex justify-end border-t border-linea pt-4"><Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular factura</Boton></div>}
          </div>
        )}
      </Dialogo>
    </>
  );
}

function FormFacturaCompra({ alListo }: { alListo: () => void }) {
  const { puede, sociedad } = useSesion();
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const plan = useQuery({ queryKey: ['conta-cuentas', sociedad?.id], enabled: puede('contabilidad:ver'), queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const facs = useQuery({ queryKey: ['compras-facturas', sociedad?.id], queryFn: () => api<FacturaCompra[]>('/compras/facturas') });
  const [d, setD] = useState({ proveedorId: '', tipo: 'FC', letra: 'A', numero: '', fecha: hoyIso(), vencimiento: '', moneda: 'ARS', tipoCambio: '', neto: '', iva: '', percepcionIva: '', percepcionIibb: '', noGravado: '', cuentaGastoId: '', detalle: '', aplicaA: '' });
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const prov = provs.data?.find((p) => p.id === d.proveedorId);
  useEffect(() => { if (prov?.cuentaGastoId) setD((v) => ({ ...v, cuentaGastoId: v.cuentaGastoId || prov.cuentaGastoId! })); }, [prov]);
  const n = (v: string) => Number(v.replace(',', '.')) || 0;
  const total = n(d.neto) + n(d.iva) + n(d.percepcionIva) + n(d.percepcionIibb) + n(d.noGravado);
  const ivaSugerido = Math.round(n(d.neto) * 0.21 * 100) / 100;
  const facturasProv = useMemo(() => (facs.data ?? []).filter((x) => x.proveedorId === d.proveedorId && x.tipo === 'FC' && !x.anulado), [facs.data, d.proveedorId]);
  const m = useMutation({
    mutationFn: () => api('/compras/facturas', { cuerpo: { ...d, letra: d.letra || null, vencimiento: d.vencimiento || null, tipoCambio: d.moneda === 'ARS' ? 1 : n(d.tipoCambio), neto: n(d.neto), iva: n(d.iva), percepcionIva: n(d.percepcionIva), percepcionIibb: n(d.percepcionIibb), noGravado: n(d.noGravado), cuentaGastoId: d.cuentaGastoId || null, aplicaA: d.tipo === 'FC' ? null : d.aplicaA || null } }),
    onSuccess: alListo,
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2"><Campo etiqueta="Proveedor"><Selector {...set('proveedorId')} required><option value="">Elegí el proveedor</option>{provs.data?.filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Selector></Campo></div>
        <Campo etiqueta="Tipo"><Selector {...set('tipo')}><option value="FC">Factura</option><option value="NC">Nota de crédito</option><option value="ND">Nota de débito</option></Selector></Campo>
        <Campo etiqueta="Letra"><Selector {...set('letra')}><option>A</option><option>B</option><option>C</option><option>E</option><option value="">—</option></Selector></Campo>
        <Campo etiqueta="Número"><Entrada {...set('numero')} placeholder="0003-00001234" required /></Campo>
        <Campo etiqueta="Fecha"><Entrada type="date" {...set('fecha')} required /></Campo>
        <Campo etiqueta="Vencimiento" ayuda={prov ? `Vacío: ${prov.plazoPagoDias} días` : undefined}><Entrada type="date" {...set('vencimiento')} /></Campo>
        <Campo etiqueta="Moneda"><Selector {...set('moneda')}><option>ARS</option><option>USD</option></Selector></Campo>
      </div>
      {d.tipo !== 'FC' && <Campo etiqueta="Ajusta a la factura"><Selector {...set('aplicaA')} required><option value="">Elegí la factura</option>{facturasProv.map((x) => <option key={x.id} value={x.id}>{x.numero} · {fecha(x.fecha)}</option>)}</Selector></Campo>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Campo etiqueta="Neto gravado"><Entrada inputMode="decimal" {...set('neto')} required /></Campo>
        <div>
          <Campo etiqueta="IVA"><Entrada inputMode="decimal" {...set('iva')} /></Campo>
          {n(d.neto) > 0 && n(d.iva) !== ivaSugerido && <button type="button" className="mt-1 text-xs text-tinta hover:underline" onClick={() => setD((v) => ({ ...v, iva: String(ivaSugerido) }))}>Usar 21 %: {numero(ivaSugerido)}</button>}
        </div>
        <Campo etiqueta="Percep. IVA"><Entrada inputMode="decimal" {...set('percepcionIva')} /></Campo>
        <Campo etiqueta="Percep. IIBB"><Entrada inputMode="decimal" {...set('percepcionIibb')} /></Campo>
        <Campo etiqueta="No gravado"><Entrada inputMode="decimal" {...set('noGravado')} /></Campo>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {d.moneda !== 'ARS' && <Campo etiqueta="Tipo de cambio"><Entrada inputMode="decimal" {...set('tipoCambio')} required /></Campo>}
        {plan.data && <div className="sm:col-span-2"><Campo etiqueta="Cuenta de gasto"><Selector {...set('cuentaGastoId')}><option value="">La del proveedor</option>{plan.data.filter((c) => c.imputable && c.activo && (c.codigo.startsWith('5') || c.codigo.startsWith('1.2'))).map((c) => <option key={c.id} value={c.id}>{c.codigo} {c.nombre}</option>)}</Selector></Campo></div>}
      </div>
      <Campo etiqueta="Detalle"><Entrada {...set('detalle')} /></Campo>
      <div className="flex items-center justify-between">
        <span className="text-sm">Total <b className="tabular-nums">{moneda(total, d.moneda)}</b></span>
        <Boton type="submit" ocupado={m.isPending}>Guardar factura</Boton>
      </div>
    </form>
  );
}
