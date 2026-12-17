import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useState } from 'react';
import { BarraFiltros, FiltroOpciones, useFiltros } from '../../componentes/Filtros';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla, Numeros } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { CuentaTesoreria } from '../../lib/caja';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Proveedor } from './Compras';

type Forma = 'transferencia' | 'cheque_propio' | 'cheque_tercero' | 'efectivo';
const COLUMNAS_FORMA: Record<Forma, string> = { transferencia: 'Transferencia', cheque_propio: 'Cheque', cheque_tercero: 'Cheque 3ro', efectivo: 'Efectivo' };
const FORMAS: Record<Forma, string> = { transferencia: 'Transferencia', cheque_propio: 'Cheque propio', cheque_tercero: 'Cheque de terceros', efectivo: 'Efectivo' };
interface Medio { forma: Forma; cuentaTesoreriaId: string; cuenta: string; importe: string; acreditacion: string | null; numeroCheque: string | null; comentario: string | null }
interface Pago { id: string; proveedor: string; numero: string | null; fecha: string; pagado: string; retGanancias: string; retIva: string; retIibb: string; retSuss: string; observaciones: string | null; historico: boolean; anulado: boolean; aplicaciones: { facturaCompraId: string; numero: string; importe: string }[]; medios: Medio[] }
interface Abierta { id: string; numero: string; fecha: string; vencimiento: string | null; saldo: string }
const ret = (p: Pago) => Number(p.retGanancias) + Number(p.retIva) + Number(p.retIibb) + Number(p.retSuss);
const por = (p: Pago, f: Forma) => p.medios.filter((m) => m.forma === f).reduce((a, m) => a + Number(m.importe), 0);
const n = (v: string) => Number(String(v).replace(',', '.')) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function Pagos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['compras-pagos', sociedad?.id], queryFn: () => api<Pago[]>('/compras/pagos') });
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<Pago | null>(null);
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => ['compras', 'conta', 'caja'].some((p) => String(x.queryKey[0]).startsWith(p)) });
  const anular = useMutation({ mutationFn: (id: string) => api(`/compras/pagos/${id}/anular`, { cuerpo: {} }), onSuccess: () => { refrescar(); setVer(null); } });
  const celda = (v: number) => (v ? numero(v) : '');
  const cuentasCaja = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const f = useFiltros();
  const [cuenta, setCuenta] = useState('');
  const filas = (q.data ?? []).filter((p) => f.pasa(p.fecha, p.proveedor, p.numero, ...p.aplicaciones.map((a) => a.numero)) && (!cuenta || p.medios.some((m) => m.cuentaTesoreriaId === cuenta)));
  const totalFiltrado = filas.reduce((a, p) => a + Number(p.pagado) + ret(p), 0);
  return (
    <>
      <Encabezado titulo="Órdenes de pago" descripcion="Qué facturas cancela cada orden, las retenciones que practicamos (se depositan en SICORE) y de qué cuentas salió la plata." acciones={puede('compras:editar') && <Boton onClick={() => setNuevo(true)}>Nueva orden de pago</Boton>} />
      <BarraFiltros f={f} placeholder="Proveedor, número de orden o de factura" resultado={`${filas.length} órdenes · total $ ${numero(totalFiltrado)}`}>
        <FiltroOpciones etiqueta="Cuenta" valor={cuenta} alCambiar={setCuenta} todas="Todas las cuentas" opciones={(cuentasCaja.data ?? []).filter((c) => c.tipo !== 'inversion').map((c) => [c.id, c.nombre])} />
      </BarraFiltros>
      <Tabla
        filas={filas}
        clave={(p) => p.id}
        alClicFila={setVer}
        vacio={q.data?.length ? 'Ninguna orden coincide con los filtros.' : 'No hay órdenes de pago.'}
        columnas={[
          { titulo: 'Emisión', celda: (p) => fecha(p.fecha) },
          { titulo: 'Orden de pago', celda: (p) => <><span className="whitespace-nowrap">{p.numero}</span>{p.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}{p.anulado && <span className="ml-2"><Insignia>Anulada</Insignia></span>}</> },
          { titulo: 'Proveedor', celda: (p) => p.proveedor },
          { titulo: 'Total', numerica: true, celda: (p) => numero(Number(p.pagado) + ret(p)) },
          { titulo: 'Retenciones', numerica: true, celda: (p) => celda(ret(p)) },
          // Una columna por forma de pago, como en APPLYSYS, solo las que aparecen en la lista
          ...(Object.entries(COLUMNAS_FORMA) as [Forma, string][]).filter(([f]) => f === 'transferencia' || filas.some((p) => por(p, f))).map(([f, titulo]) => ({ titulo, numerica: true, celda: (p: Pago) => celda(por(p, f)) })),
          { titulo: 'Cancela', celda: (p) => <Numeros numeros={p.aplicaciones.map((a) => a.numero)} vacio={<span className="text-atencion">Sin aplicar</span>} /> },
        ]}
      />
      <Dialogo abierto={nuevo} titulo="Nueva orden de pago" alCerrar={() => setNuevo(false)} ancho="max-w-3xl">
        <FormPago alListo={() => { refrescar(); setNuevo(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `Orden de pago ${ver.numero ?? ''} · ${ver.proveedor}` : ''} alCerrar={() => setVer(null)}>
        {ver && (
          <div className="space-y-4 text-sm">
            {anular.isError && <Aviso tipo="error">{mensajeDeError(anular.error)}</Aviso>}
            <p>Emisión {fecha(ver.fecha)} · Total {numero(Number(ver.pagado) + ret(ver))} · Pagado {numero(ver.pagado)} · Retenciones {numero(ret(ver))}</p>
            {ret(ver) > 0 && <p className="text-texto-suave">Ganancias {numero(ver.retGanancias)} · IVA {numero(ver.retIva)} · IIBB {numero(ver.retIibb)} · SUSS {numero(ver.retSuss)}</p>}
            <section>
              <h3 className="mb-1 font-medium">Comprobantes que cancela</h3>
              <ul className="divide-y divide-linea rounded border border-linea">{ver.aplicaciones.map((a) => <li key={a.facturaCompraId} className="flex justify-between px-3 py-1.5"><span>{a.numero}</span><span className="tabular-nums">{numero(a.importe)}</span></li>)}</ul>
            </section>
            {ver.medios.length > 0 && (
              <section>
                <h3 className="mb-1 font-medium">Formas de pago</h3>
                <ul className="divide-y divide-linea rounded border border-linea">{ver.medios.map((m, i) => <li key={i} className="flex justify-between gap-3 px-3 py-1.5"><span>{FORMAS[m.forma]} · {m.cuenta}{m.numeroCheque ? ` · cheque ${m.numeroCheque}` : ''}{m.acreditacion ? ` · acredita ${fecha(m.acreditacion)}` : ''}</span><span className="tabular-nums">{numero(m.importe)}</span></li>)}</ul>
              </section>
            )}
            {puede('compras:aprobar') && !ver.anulado && !ver.historico && <div className="flex justify-end"><Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular orden de pago</Boton></div>}
          </div>
        )}
      </Dialogo>
    </>
  );
}

/** Si al proveedor se le retiene, por qué, y quién lo decidió. Se puede definir desde la misma orden. */
function MarcaRetencion({ proveedor, alCambiar }: { proveedor: Proveedor; alCambiar: () => void }) {
  const { puede } = useSesion();
  const [editando, setEditando] = useState(false);
  const [d, setD] = useState({ sujetoRetencion: proveedor.sujetoRetencion, motivo: proveedor.retencionMotivo ?? '', regimenGanancias: String(proveedor.regimenGanancias ?? 94) });
  useEffect(() => { setEditando(false); setD({ sujetoRetencion: proveedor.sujetoRetencion, motivo: proveedor.retencionMotivo ?? '', regimenGanancias: String(proveedor.regimenGanancias ?? 94) }); }, [proveedor.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMutation({ mutationFn: () => api(`/compras/proveedores/${proveedor.id}/retencion`, { cuerpo: { sujetoRetencion: d.sujetoRetencion, motivo: d.motivo, regimenGanancias: d.sujetoRetencion ? Number(d.regimenGanancias) : null } }), onSuccess: () => { setEditando(false); alCambiar(); } });
  const definida = !!proveedor.retencionDefinidaEl;
  return (
    <div className={`rounded border px-3 py-2 text-sm ${definida ? 'border-linea bg-superficie' : 'border-atencion/30 bg-atencion-fondo'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {definida ? (
            <>
              <b>{proveedor.sujetoRetencion ? `Se le retiene Ganancias (régimen ${proveedor.regimenGanancias ?? '—'})` : 'No se le retiene'}</b>
              {proveedor.retencionMotivo && <>: {proveedor.retencionMotivo}</>}
              <span className="text-texto-suave"> · lo definió {proveedor.retencionDefinidaPorNombre ?? 'alguien'} el {fecha(proveedor.retencionDefinidaEl!.slice(0, 10))}</span>
            </>
          ) : (
            <><b>Todavía nadie definió si a este proveedor se le retiene.</b> {proveedor.sujetoRetencion ? `Hoy figura que sí (régimen ${proveedor.regimenGanancias ?? '—'}).` : 'Hoy figura que no.'}</>
          )}
        </span>
        {puede('compras:editar') && !editando && <button type="button" className="text-tinta hover:underline" onClick={() => setEditando(true)}>{definida ? 'Cambiar' : 'Definir'}</button>}
      </div>
      <FormRetencion abierto={editando} d={d} setD={setD} m={m} alCancelar={() => setEditando(false)} />
    </div>
  );
}

function FormRetencion({ abierto, d, setD, m, alCancelar }: { abierto: boolean; d: { sujetoRetencion: boolean; motivo: string; regimenGanancias: string }; setD: (x: { sujetoRetencion: boolean; motivo: string; regimenGanancias: string }) => void; m: { mutate: () => void; isPending: boolean; isError: boolean; error: unknown }; alCancelar: () => void }) {
  if (!abierto) return null;
  return (
    <div className="mt-2 space-y-2">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2"><input type="radio" checked={!d.sujetoRetencion} onChange={() => setD({ ...d, sujetoRetencion: false })} /> No se le retiene</label>
        <label className="flex items-center gap-2"><input type="radio" checked={d.sujetoRetencion} onChange={() => setD({ ...d, sujetoRetencion: true })} /> Se le retiene Ganancias</label>
        {d.sujetoRetencion && <label className="flex items-center gap-2">Régimen RG 830 <Entrada className="w-20" inputMode="numeric" value={d.regimenGanancias} onChange={(e) => setD({ ...d, regimenGanancias: e.target.value })} /></label>}
      </div>
      <Entrada placeholder="Por qué (por ejemplo: monotributista, certificado de exclusión, servicio del exterior)" value={d.motivo} onChange={(e) => setD({ ...d, motivo: e.target.value })} />
      <div className="flex justify-end gap-2"><Boton type="button" variante="texto" onClick={alCancelar}>Cancelar</Boton><Boton type="button" ocupado={m.isPending} disabled={d.motivo.trim().length < 3} onClick={() => m.mutate()}>Guardar para todas las órdenes</Boton></div>
    </div>
  );
}

interface FilaMedio { forma: Forma; cuentaTesoreriaId: string; importe: string; acreditacion: string; numeroCheque: string; comentario: string }

function FormPago({ alListo }: { alListo: () => void }) {
  const { sociedad } = useSesion();
  const qc = useQueryClient();
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const [d, setD] = useState({ proveedorId: '', numero: '', fecha: hoyIso(), retGanancias: '', retIva: '', retIibb: '', retSuss: '' });
  const [aplic, setAplic] = useState<Record<string, string>>({});
  const nuevaFila = (importe = ''): FilaMedio => ({ forma: 'transferencia', cuentaTesoreriaId: '', importe, acreditacion: d.fecha, numeroCheque: '', comentario: 'Orden de pago a proveedor' });
  const [medios, setMedios] = useState<FilaMedio[]>([nuevaFila()]);
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const proveedor = provs.data?.find((p) => p.id === d.proveedorId);
  const cc = useQuery({ queryKey: ['compras-cc', d.proveedorId], enabled: !!d.proveedorId, queryFn: () => api<{ facturasAbiertas: Abierta[] }>(`/compras/cuenta-corriente/${d.proveedorId}`) });
  const abiertas = (cc.data?.facturasAbiertas ?? []).filter((f) => Number(f.saldo) > 0);
  const aplicaciones = Object.entries(aplic).filter(([, v]) => n(v) > 0).map(([facturaCompraId, v]) => ({ facturaCompraId, importe: n(v) }));
  const aAplicar = r2(aplicaciones.reduce((a, x) => a + x.importe, 0));
  const retenciones = r2(n(d.retGanancias) + n(d.retIva) + n(d.retIibb) + n(d.retSuss));
  const pagado = r2(medios.reduce((a, m) => a + n(m.importe), 0));
  const falta = r2(aAplicar - retenciones - pagado);
  // La retención de Ganancias se calcula sola con la RG 830 vigente, lo pagado en el mes y la marca del proveedor
  const calculo = useQuery({
    queryKey: ['compras-retencion', d.proveedorId, d.fecha, JSON.stringify(aplicaciones), proveedor?.sujetoRetencion],
    enabled: !!d.proveedorId && aplicaciones.length > 0,
    queryFn: () => api<{ aplica: boolean; motivo: string; retencion?: string; base?: string; acumulado?: string; minimoNoSujeto?: string; regimen?: { codigo: number; concepto: string }; pagosAnteriores?: number }>('/compras/pagos/calcular-retencion', { cuerpo: { proveedorId: d.proveedorId, fecha: d.fecha, aplicaciones } }),
  });
  useEffect(() => {
    if (!calculo.data) return;
    const r = calculo.data.aplica ? Number(calculo.data.retencion) : 0;
    setD((v) => ({ ...v, retGanancias: r ? String(r) : '' }));
  }, [calculo.data]);
  const fila = (i: number, cambio: Partial<FilaMedio>) => setMedios((ms) => ms.map((m, j) => (j === i ? { ...m, ...cambio } : m)));
  /** Como dejar el importe en 0 en APPLYSYS: completa lo que falta para cubrir los comprobantes elegidos. */
  const agregarTotal = () => {
    if (falta <= 0) return;
    const vacia = medios.findIndex((m) => !n(m.importe));
    if (vacia >= 0) fila(vacia, { importe: String(falta) });
    else setMedios((ms) => [...ms, { ...nuevaFila(String(falta)), cuentaTesoreriaId: ms.at(-1)?.cuentaTesoreriaId ?? '' }]);
  };
  const usables = (cuentas.data ?? []).filter((c) => c.activo && c.tipo !== 'inversion' && c.moneda === 'ARS');
  const m = useMutation({
    mutationFn: () =>
      api('/compras/pagos', {
        cuerpo: {
          ...d,
          numero: d.numero || null,
          pagado,
          retGanancias: n(d.retGanancias),
          retIva: n(d.retIva),
          retIibb: n(d.retIibb),
          retSuss: n(d.retSuss),
          aplicaciones,
          medios: medios.filter((x) => n(x.importe) > 0).map((x) => ({ forma: x.forma, cuentaTesoreriaId: x.cuentaTesoreriaId, importe: n(x.importe), acreditacion: x.acreditacion || d.fecha, numeroCheque: x.numeroCheque || null, comentario: x.comentario || null })),
        },
      }),
    onSuccess: alListo,
  });
  const listo = !!d.proveedorId && pagado > 0 && medios.every((x) => !n(x.importe) || x.cuentaTesoreriaId) && (aAplicar === 0 || Math.abs(falta) <= 0.01);
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (listo) m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2"><Campo etiqueta="Proveedor"><Selector {...set('proveedorId')} onChange={(e) => { setD({ ...d, proveedorId: e.target.value, retGanancias: '' }); setAplic({}); }} required><option value="">Elegí el proveedor</option>{provs.data?.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Selector></Campo></div>
        <Campo etiqueta="Emisión"><Entrada type="date" {...set('fecha')} onChange={(e) => { const f = e.target.value; setD({ ...d, fecha: f }); setMedios((ms) => ms.map((x) => (x.acreditacion === d.fecha ? { ...x, acreditacion: f } : x))); }} required /></Campo>
        <Campo etiqueta="Número" ayuda="Vacío: el que sigue"><Entrada {...set('numero')} /></Campo>
      </div>
      {proveedor && <MarcaRetencion proveedor={proveedor} alCambiar={() => qc.invalidateQueries({ queryKey: ['compras-proveedores'] })} />}
      {d.proveedorId && (
        <section>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-medium">Comprobantes a aplicar</h3>{abiertas.length > 0 && <button type="button" className="text-sm text-tinta hover:underline" onClick={() => setAplic(Object.fromEntries(abiertas.map((f) => [f.id, f.saldo])))}>Marcar todos</button>}</div>
          {abiertas.length ? (
            <ul className="divide-y divide-linea rounded border border-linea text-sm">
              {abiertas.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={n(aplic[f.id] ?? '') > 0} onChange={(e) => setAplic({ ...aplic, [f.id]: e.target.checked ? f.saldo : '' })} />{f.numero} <span className="text-texto-suave">· {fecha(f.fecha)} · vence {fecha(f.vencimiento)}</span></label>
                  <span className="flex items-center gap-2"><span className="text-xs text-texto-suave tabular-nums">saldo {numero(f.saldo)}</span><Entrada className="w-32 text-right" inputMode="decimal" value={aplic[f.id] ?? ''} onChange={(e) => setAplic({ ...aplic, [f.id]: e.target.value })} aria-label={`Aplicar a ${f.numero}`} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-texto-suave">No hay comprobantes con saldo de este proveedor.</p>}
        </section>
      )}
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
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-medium">Formas de pago</h3>
          <span className="flex gap-3 text-sm">
            <button type="button" className="text-tinta hover:underline disabled:text-texto-suave disabled:no-underline" disabled={falta <= 0} onClick={agregarTotal}>Agregar total{falta > 0 ? ` (${numero(falta)})` : ''}</button>
            <button type="button" className="text-tinta hover:underline" onClick={() => setMedios([...medios, nuevaFila()])}>Otra forma de pago</button>
          </span>
        </div>
        <ul className="space-y-2">
          {medios.map((x, i) => (
            <li key={i} className="grid grid-cols-2 gap-2 rounded border border-linea p-2 sm:grid-cols-6">
              <Selector aria-label="Forma de pago" value={x.forma} onChange={(e) => fila(i, { forma: e.target.value as Forma })}>{Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selector>
              <div className="sm:col-span-2"><Selector aria-label="Sale de" value={x.cuentaTesoreriaId} onChange={(e) => fila(i, { cuentaTesoreriaId: e.target.value })}><option value="">Sale de…</option>{usables.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></div>
              <Entrada aria-label="Importe" className="text-right" inputMode="decimal" placeholder="Importe" value={x.importe} onChange={(e) => fila(i, { importe: e.target.value })} />
              <Entrada aria-label="Acreditación" type="date" value={x.acreditacion} onChange={(e) => fila(i, { acreditacion: e.target.value })} />
              <span className="flex items-center gap-2">
                {x.forma.startsWith('cheque') ? <Entrada aria-label="Número de cheque" placeholder="N° cheque" value={x.numeroCheque} onChange={(e) => fila(i, { numeroCheque: e.target.value })} /> : <Entrada aria-label="Comentario" placeholder="Comentario" value={x.comentario} onChange={(e) => fila(i, { comentario: e.target.value })} />}
                {medios.length > 1 && <button type="button" aria-label="Quitar forma de pago" className="text-texto-suave hover:text-negativo" onClick={() => setMedios(medios.filter((_, j) => j !== i))}>×</button>}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="grid grid-cols-2 gap-2 rounded bg-superficie px-3 py-2 text-sm tabular-nums sm:grid-cols-4">
        <span>A aplicar <b>{numero(aAplicar)}</b></span>
        <span>Retenciones <b>{numero(retenciones)}</b></span>
        <span>Pagado <b>{numero(pagado)}</b></span>
        <span className={aAplicar > 0 && Math.abs(falta) > 0.01 ? 'text-negativo' : ''}>Diferencia <b>{numero(aAplicar > 0 ? falta : 0)}</b></span>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-texto-suave">{aAplicar > 0 && Math.abs(falta) > 0.01 ? 'La diferencia tiene que dar cero para grabar.' : 'Sin comprobantes elegidos queda como pago a cuenta.'}</span>
        <Boton type="submit" ocupado={m.isPending} disabled={!listo}>Grabar orden de pago</Boton>
      </div>
    </form>
  );
}
