import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, moneda, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { ESTADO_FACTURA, type EstadoFactura } from '../../lib/ventas';
import { FormFacturaCompra, JURISDICCIONES_IIBB } from './FormFacturaCompra';

export interface FacturaCompra { id: string; proveedorId: string; proveedor: string; tipo: 'FC' | 'NC' | 'ND'; letra: string | null; numero: string; fecha: string; vencimiento: string | null; moneda: string; tipoCambio: string; neto: string; iva: string; percepcionIva: string; percepcionIibb: string; noGravado: string; total: string; totalLocal: string; detalle: string | null; historico: boolean; anulado: boolean; saldo: string | null; estado: EstadoFactura | null }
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
          { titulo: 'Estado', celda: (x) => <>{x.anulado ? <Insignia>Anulada</Insignia> : x.estado && <Insignia tono={ESTADO_FACTURA[x.estado].tono}>{estadoCompra(x.estado)}</Insignia>}{x.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}</> },
        ]}
      />
      <Dialogo abierto={nueva} titulo="Agregar factura de compras" alCerrar={() => setNueva(false)} ancho="max-w-6xl">
        <FormFacturaCompra alListo={() => { refrescar(); setNueva(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `${TIPOS[ver.tipo]} ${ver.letra ?? ''} ${ver.numero}` : ''} alCerrar={() => setVer(null)} ancho="max-w-3xl">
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
              {ver.detalle && <div className="col-span-2"><dt className="text-texto-suave">Comentario</dt><dd>{ver.detalle}</dd></div>}
            </dl>
            <DetalleFactura id={ver.id} moneda={ver.moneda} />
            {puede('compras:aprobar') && !ver.anulado && !ver.historico && <div className="flex justify-end border-t border-linea pt-4"><Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular factura</Boton></div>}
          </div>
        )}
      </Dialogo>
    </>
  );
}

interface Detalle { fechaDdjj: string | null; lineas: { id: string; cuenta: string; codigo: string; tipoIva: string; alicuota: string; importe: string; iva: string; departamento: string | null; comentario: string | null }[]; percepciones: { id: string; tipo: string; jurisdiccion: string | null; importe: string }[] }

function DetalleFactura({ id, moneda: mon }: { id: string; moneda: string }) {
  const q = useQuery({ queryKey: ['compras-factura', id], queryFn: () => api<Detalle>(`/compras/facturas/${id}`) });
  if (!q.data) return null;
  const tasa = (l: Detalle['lineas'][number]) => (l.tipoIva === 'gravado' ? `${numero(l.alicuota, Number(l.alicuota) % 1 ? 1 : 0)} %` : l.tipoIva === 'exento' ? 'Exento' : 'No gravado');
  const provincia = (c: string | null) => JURISDICCIONES_IIBB.find(([x]) => x === c)?.[1] ?? c ?? '';
  return (
    <div className="space-y-3">
      {q.data.fechaDdjj && <p className="text-texto-suave">Fecha DDJJ: {fecha(q.data.fechaDdjj)}</p>}
      {q.data.lineas.length > 0 && (
        <Tabla
          filas={q.data.lineas}
          clave={(l) => l.id}
          vacio=""
          columnas={[
            { titulo: 'Cuenta', celda: (l) => `${l.cuenta} · ${l.codigo}` },
            { titulo: 'Tasa IVA', celda: tasa },
            { titulo: 'Importe', numerica: true, celda: (l) => moneda(l.importe, mon) },
            { titulo: 'IVA', numerica: true, celda: (l) => numero(l.iva) },
            { titulo: 'Dpto. / comentario', celda: (l) => [l.departamento, l.comentario].filter(Boolean).join(' · ') },
          ]}
        />
      )}
      {q.data.percepciones.length > 0 && <p>Percepciones: {q.data.percepciones.map((p) => `${p.tipo === 'iibb' ? `IIBB ${provincia(p.jurisdiccion)}` : 'IVA'} ${numero(p.importe)}`).join(' · ')}</p>}
    </div>
  );
}
