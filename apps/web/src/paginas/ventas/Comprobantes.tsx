import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { BarraFiltros, FiltroOpciones, useFiltros } from '../../componentes/Filtros';
import { api } from '../../lib/api';
import { fecha, moneda, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { type Comprobante, ESTADO_FACTURA } from '../../lib/ventas';
import { FormComprobante } from './FormComprobante';

const TIPOS = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' } as const;

export function Comprobantes() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const comps = useQuery({ queryKey: ['ventas-comprobantes'], queryFn: () => api<Comprobante[]>('/ventas/comprobantes') });
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<Comprobante | null>(null);
  const [f, setF] = useState({ tipo: '', estado: '' });
  const b = useFiltros();
  const filas = useMemo(
    () => (comps.data ?? []).filter((c) => (!f.tipo || c.tipo === f.tipo) && (!f.estado || c.estado === f.estado) && b.pasa(c.fecha, c.cliente, c.numero, c.detalle)),
    [comps.data, f, b.pasa], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('ventas') });
  const anular = useMutation({ mutationFn: (id: string) => api(`/ventas/comprobantes/${id}/anular`, { cuerpo: {} }), onSuccess: () => { refrescar(); setVer(null); } });

  return (
    <>
      <Encabezado titulo="Comprobantes emitidos" descripcion="Facturas, notas de crédito y notas de débito, con su saldo y estado de cobro." acciones={puede('ventas:editar') && <Boton onClick={() => setNuevo(true)}>Nuevo comprobante</Boton>} />
      <BarraFiltros f={b} placeholder="Cliente, número o detalle" resultado={`${filas.length} comprobantes`}>
        <FiltroOpciones etiqueta="Tipo" valor={f.tipo} alCambiar={(v) => setF({ ...f, tipo: v })} todas="Todos los tipos" opciones={Object.entries(TIPOS)} />
        <FiltroOpciones etiqueta="Estado" valor={f.estado} alCambiar={(v) => setF({ ...f, estado: v })} todas="Todos los estados" opciones={Object.entries(ESTADO_FACTURA).map(([k, v]) => [k, v.texto])} />
      </BarraFiltros>
      <Tabla
        filas={filas}
        clave={(c) => c.id}
        alClicFila={setVer}
        vacio="No hay comprobantes cargados."
        columnas={[
          { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
          { titulo: 'Comprobante', celda: (c) => <><span className="whitespace-nowrap tabular-nums">{c.tipo} {c.letra} {c.numero}</span>{c.fce && <span className="ml-2"><Insignia tono="tinta">FCE</Insignia></span>}{c.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}{c.anulado && <span className="ml-2"><Insignia>Anulado</Insignia></span>}</> },
          { titulo: 'Cliente', celda: (c) => c.cliente },
          { titulo: 'Total', numerica: true, celda: (c) => moneda(c.total, c.moneda) },
          { titulo: 'En pesos', numerica: true, celda: (c) => numero(c.totalLocal) },
          { titulo: 'Vence', celda: (c) => fecha(c.vencimiento) },
          { titulo: 'Saldo', numerica: true, celda: (c) => (c.saldo !== null ? numero(c.saldo) : '') },
          { titulo: 'Estado', celda: (c) => c.estado && <Insignia tono={ESTADO_FACTURA[c.estado].tono}>{ESTADO_FACTURA[c.estado].texto}</Insignia> },
        ]}
      />
      <Dialogo abierto={nuevo} titulo="Nuevo comprobante" alCerrar={() => setNuevo(false)} ancho="max-w-3xl">
        <FormComprobante alListo={() => { refrescar(); setNuevo(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `${TIPOS[ver.tipo]} ${ver.letra ?? ''} ${ver.numero}` : ''} alCerrar={() => setVer(null)} ancho="max-w-xl">
        {ver && (
          <div className="space-y-4 text-sm">
            {anular.isError && <Aviso tipo="error">{mensajeDeError(anular.error)}</Aviso>}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
              <div><dt className="text-texto-suave">Cliente</dt><dd>{ver.cliente}</dd></div>
              <div><dt className="text-texto-suave">Fecha / vencimiento</dt><dd>{fecha(ver.fecha)} · {fecha(ver.vencimiento)}</dd></div>
              <div><dt className="text-texto-suave">Neto + IVA</dt><dd className="tabular-nums">{moneda(ver.neto, ver.moneda)} + {moneda(ver.iva, ver.moneda)}</dd></div>
              <div><dt className="text-texto-suave">Total</dt><dd className="tabular-nums">{moneda(ver.total, ver.moneda)}{ver.moneda !== 'ARS' && ` × ${numero(ver.tipoCambio, 4)} = ${numero(ver.totalLocal)}`}</dd></div>
              {ver.detalle && <div className="col-span-2"><dt className="text-texto-suave">Detalle</dt><dd>{ver.detalle}</dd></div>}
              {ver.ordenCompra && <div><dt className="text-texto-suave">Orden de compra</dt><dd>{ver.ordenCompra}</dd></div>}
              {ver.estado && <div><dt className="text-texto-suave">Estado</dt><dd><Insignia tono={ESTADO_FACTURA[ver.estado].tono}>{ESTADO_FACTURA[ver.estado].texto}</Insignia>{ver.fechaCobro && ` · cobrada el ${fecha(ver.fechaCobro)}`}</dd></div>}
              {ver.tipo === 'FC' && <div><dt className="text-texto-suave">Cuotas del plan</dt><dd>{ver.cuotas.length || 'Sin asignar'}</dd></div>}
            </dl>
            {puede('ventas:aprobar') && !ver.anulado && (
              <div className="flex justify-end border-t border-linea pt-4">
                <Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular comprobante</Boton>
              </div>
            )}
          </div>
        )}
      </Dialogo>
    </>
  );
}
