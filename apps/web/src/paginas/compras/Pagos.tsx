import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { CuentaTesoreria } from '../../lib/caja';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Proveedor } from './Compras';

interface Pago { id: string; proveedor: string; numero: string | null; fecha: string; pagado: string; retGanancias: string; retIva: string; retIibb: string; retSuss: string; historico: boolean; anulado: boolean; aplicaciones: { facturaCompraId: string; numero: string; importe: string }[] }
interface Abierta { id: string; numero: string; fecha: string; vencimiento: string | null; saldo: string }
const ret = (p: Pago) => Number(p.retGanancias) + Number(p.retIva) + Number(p.retIibb) + Number(p.retSuss);

export function Pagos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['compras-pagos', sociedad?.id], queryFn: () => api<Pago[]>('/compras/pagos') });
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<Pago | null>(null);
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => ['compras', 'conta', 'caja'].some((p) => String(x.queryKey[0]).startsWith(p)) });
  const anular = useMutation({ mutationFn: (id: string) => api(`/compras/pagos/${id}/anular`, { cuerpo: {} }), onSuccess: () => { refrescar(); setVer(null); } });
  return (
    <>
      <Encabezado titulo="Pagos a proveedores" descripcion="Órdenes de pago: lo transferido, las retenciones que practicamos (se depositan en SICORE) y qué facturas cancelan." acciones={puede('compras:editar') && <Boton onClick={() => setNuevo(true)}>Registrar pago</Boton>} />
      <Tabla
        filas={q.data ?? []}
        clave={(p) => p.id}
        alClicFila={setVer}
        vacio="No hay pagos registrados."
        columnas={[
          { titulo: 'Fecha', celda: (p) => fecha(p.fecha) },
          { titulo: 'Orden', celda: (p) => <>{p.numero}{p.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}{p.anulado && <span className="ml-2"><Insignia>Anulado</Insignia></span>}</> },
          { titulo: 'Proveedor', celda: (p) => p.proveedor },
          { titulo: 'Pagado', numerica: true, celda: (p) => numero(p.pagado) },
          { titulo: 'Retenciones', numerica: true, celda: (p) => (ret(p) ? numero(ret(p)) : '') },
          { titulo: 'Cancela', celda: (p) => p.aplicaciones.map((a) => a.numero).join(', ') || <span className="text-atencion">Sin aplicar</span> },
        ]}
      />
      <Dialogo abierto={nuevo} titulo="Registrar pago" alCerrar={() => setNuevo(false)} ancho="max-w-2xl">
        <FormPago alListo={() => { refrescar(); setNuevo(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `Pago ${ver.numero ?? ''} · ${ver.proveedor}` : ''} alCerrar={() => setVer(null)}>
        {ver && (
          <div className="space-y-4 text-sm">
            {anular.isError && <Aviso tipo="error">{mensajeDeError(anular.error)}</Aviso>}
            <p>Pagado {numero(ver.pagado)} · Ganancias {numero(ver.retGanancias)} · IVA {numero(ver.retIva)} · IIBB {numero(ver.retIibb)} · SUSS {numero(ver.retSuss)}</p>
            <ul className="divide-y divide-linea rounded border border-linea">{ver.aplicaciones.map((a) => <li key={a.facturaCompraId} className="flex justify-between px-3 py-1.5"><span>{a.numero}</span><span className="tabular-nums">{numero(a.importe)}</span></li>)}</ul>
            {puede('compras:aprobar') && !ver.anulado && !ver.historico && <div className="flex justify-end"><Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular pago</Boton></div>}
          </div>
        )}
      </Dialogo>
    </>
  );
}

function FormPago({ alListo }: { alListo: () => void }) {
  const { sociedad } = useSesion();
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const [d, setD] = useState({ proveedorId: '', numero: '', fecha: hoyIso(), cuentaTesoreriaId: '', pagado: '', retGanancias: '', retIva: '', retIibb: '', retSuss: '' });
  const [aplic, setAplic] = useState<Record<string, string>>({});
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const cc = useQuery({ queryKey: ['compras-cc', d.proveedorId], enabled: !!d.proveedorId, queryFn: () => api<{ facturasAbiertas: Abierta[] }>(`/compras/cuenta-corriente/${d.proveedorId}`) });
  const n = (v: string) => Number(v.replace(',', '.')) || 0;
  const cancela = n(d.pagado) + n(d.retGanancias) + n(d.retIva) + n(d.retIibb) + n(d.retSuss);
  const abiertas = (cc.data?.facturasAbiertas ?? []).filter((f) => Number(f.saldo) > 0);
  const elegidas = Object.values(aplic).reduce((a, v) => a + n(v), 0);
  const aplicaciones = Object.entries(aplic).filter(([, v]) => n(v) > 0).map(([facturaCompraId, v]) => ({ facturaCompraId, importe: n(v) }));
  // La retención de Ganancias se calcula sola con la RG 830 vigente y lo pagado en el mes
  const calculo = useQuery({
    queryKey: ['compras-retencion', d.proveedorId, d.fecha, JSON.stringify(aplicaciones)],
    enabled: !!d.proveedorId && aplicaciones.length > 0,
    queryFn: () => api<{ aplica: boolean; motivo: string; retencion?: string; base?: string; acumulado?: string; minimoNoSujeto?: string; regimen?: { codigo: number; concepto: string }; pagosAnteriores?: number }>('/compras/pagos/calcular-retencion', { cuerpo: { proveedorId: d.proveedorId, fecha: d.fecha, aplicaciones } }),
  });
  useEffect(() => {
    if (!calculo.data) return;
    const ret = calculo.data.aplica ? Number(calculo.data.retencion) : 0;
    setD((v) => ({ ...v, retGanancias: ret ? String(ret) : '', pagado: String(Math.round((elegidas - ret - n(v.retIva) - n(v.retIibb) - n(v.retSuss)) * 100) / 100) }));
  }, [calculo.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMutation({
    mutationFn: () => api('/compras/pagos', { cuerpo: { ...d, cuentaTesoreriaId: d.cuentaTesoreriaId || null, pagado: n(d.pagado), retGanancias: n(d.retGanancias), retIva: n(d.retIva), retIibb: n(d.retIibb), retSuss: n(d.retSuss), aplicaciones: Object.entries(aplic).filter(([, v]) => n(v) > 0).map(([facturaCompraId, v]) => ({ facturaCompraId, importe: n(v) })) } }),
    onSuccess: alListo,
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2"><Campo etiqueta="Proveedor"><Selector {...set('proveedorId')} onChange={(e) => { setD({ ...d, proveedorId: e.target.value }); setAplic({}); }} required><option value="">Elegí el proveedor</option>{provs.data?.sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Selector></Campo></div>
        <Campo etiqueta="Fecha"><Entrada type="date" {...set('fecha')} required /></Campo>
        <Campo etiqueta="Orden de pago" ayuda="Vacío: el número que sigue"><Entrada {...set('numero')} /></Campo>
        <Campo etiqueta="Sale de"><Selector {...set('cuentaTesoreriaId')} required><option value="">Elegí la cuenta</option>{cuentas.data?.filter((c) => c.activo && c.tipo !== 'inversion').map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.moneda !== 'ARS' ? ` (${c.moneda})` : ''}</option>)}</Selector></Campo>
        <Campo etiqueta="Transferido ($)"><Entrada inputMode="decimal" {...set('pagado')} required /></Campo>
      </div>
      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-medium">Retenciones que practicamos</legend>
        <Campo etiqueta="Ganancias"><Entrada inputMode="decimal" {...set('retGanancias')} /></Campo>
        <Campo etiqueta="IVA"><Entrada inputMode="decimal" {...set('retIva')} /></Campo>
        <Campo etiqueta="IIBB"><Entrada inputMode="decimal" {...set('retIibb')} /></Campo>
        <Campo etiqueta="SUSS"><Entrada inputMode="decimal" {...set('retSuss')} /></Campo>
      </fieldset>
      {calculo.data && (
        <p className="rounded bg-superficie px-3 py-2 text-xs text-texto-suave">
          {calculo.data.aplica ? (
            <>Ganancias, régimen {calculo.data.regimen!.codigo} ({calculo.data.regimen!.concepto}): base sin IVA {numero(calculo.data.base!)}; acumulado del mes {numero(calculo.data.acumulado!)}{calculo.data.pagosAnteriores ? ` (${calculo.data.pagosAnteriores} pagos anteriores)` : ''}; mínimo no sujeto {numero(calculo.data.minimoNoSujeto!)}. {calculo.data.motivo}. <b className="text-texto">Retención: $ {numero(calculo.data.retencion!)}</b></>
          ) : calculo.data.motivo}
        </p>
      )}
      {d.proveedorId && (
        <section>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-medium">Facturas que cancela</h3>{abiertas.length > 0 && <button type="button" className="text-sm text-tinta hover:underline" onClick={() => setAplic(Object.fromEntries(abiertas.map((f) => [f.id, f.saldo])))}>Elegir todas</button>}</div>
          {abiertas.length ? (
            <ul className="divide-y divide-linea rounded border border-linea text-sm">
              {abiertas.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span>{f.numero} <span className="text-texto-suave">· vence {fecha(f.vencimiento)}</span></span>
                  <span className="flex items-center gap-2"><span className="text-xs text-texto-suave tabular-nums">saldo {numero(f.saldo)}</span><Entrada className="w-32 text-right" inputMode="decimal" value={aplic[f.id] ?? ''} onChange={(e) => setAplic({ ...aplic, [f.id]: e.target.value })} aria-label={`Cancelar de ${f.numero}`} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-texto-suave">No hay facturas con saldo de este proveedor.</p>}
        </section>
      )}
      <div className="flex items-center justify-between text-sm">
        <span className="tabular-nums text-texto-suave">Cancela {numero(cancela)} · facturas elegidas {numero(elegidas)}{elegidas > 0 && Math.abs(elegidas - cancela) > 0.01 && <span className="text-atencion"> · diferencia {numero(elegidas - cancela)}</span>}</span>
        <Boton type="submit" ocupado={m.isPending}>Guardar pago</Boton>
      </div>
    </form>
  );
}
