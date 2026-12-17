import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla, Numeros } from '../../componentes/ui';
import { BarraFiltros, useFiltros } from '../../componentes/Filtros';
import { api } from '../../lib/api';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { CuentaTesoreria } from '../../lib/caja';
import { type Cliente, ESTADO_FACTURA, type EstadoFactura } from '../../lib/ventas';

interface Cobro { id: string; clienteId: string; cliente: string; numero: string | null; fecha: string; formaPago: string; cuenta: string | null; recibido: string; retIva: string; retGanancias: string; retSuss: string; retIibb: string; historico: boolean; anulado: boolean; aplicaciones: { comprobanteId: string; numero: string; importe: string }[] }
interface CuentaCorriente { facturasAbiertas: { id: string; numero: string; fecha: string; vencimiento: string | null; saldo: string; estado: EstadoFactura; moneda: string; pendienteMoneda: string }[] }

const retenciones = (c: Cobro) => Number(c.retIva) + Number(c.retGanancias) + Number(c.retSuss) + Number(c.retIibb);

export function Cobros() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const cobros = useQuery({ queryKey: ['ventas-cobros'], queryFn: () => api<Cobro[]>('/ventas/cobros') });
  const [nuevo, setNuevo] = useState(false);
  const [ver, setVer] = useState<Cobro | null>(null);
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('ventas') });
  const anular = useMutation({ mutationFn: (id: string) => api(`/ventas/cobros/${id}/anular`, { cuerpo: {} }), onSuccess: () => { refrescar(); setVer(null); } });
  const b = useFiltros();
  const filas = (cobros.data ?? []).filter((c) => b.pasa(c.fecha, c.cliente, c.numero, c.formaPago, c.cuenta, ...c.aplicaciones.map((a) => a.numero)));

  return (
    <>
      <Encabezado titulo="Cobros" descripcion="Recibos con lo que entró al banco, las retenciones que practicó el cliente y a qué facturas se aplicó." acciones={puede('ventas:editar') && <Boton onClick={() => setNuevo(true)}>Registrar cobro</Boton>} />
      <BarraFiltros f={b} placeholder="Cliente, recibo o factura" resultado={`${filas.length} cobros · recibido $ ${numero(filas.reduce((a, c) => a + Number(c.recibido), 0))}`} />
      <Tabla
        filas={filas}
        clave={(c) => c.id}
        alClicFila={setVer}
        vacio="No hay cobros registrados."
        columnas={[
          { titulo: 'Fecha', celda: (c) => fecha(c.fecha) },
          { titulo: 'Recibo', celda: (c) => <>{c.numero}{c.historico && <span className="ml-2"><Insignia>APPLYSYS</Insignia></span>}{c.anulado && <span className="ml-2"><Insignia>Anulado</Insignia></span>}</> },
          { titulo: 'Cliente', celda: (c) => c.cliente },
          { titulo: 'Forma', celda: (c) => c.formaPago },
          { titulo: 'Recibido', numerica: true, celda: (c) => numero(c.recibido) },
          { titulo: 'Retenciones', numerica: true, celda: (c) => numero(retenciones(c)) },
          { titulo: 'Aplicado a', celda: (c) => <Numeros numeros={c.aplicaciones.map((a) => a.numero)} vacio={<span className="text-atencion">Sin aplicar</span>} /> },
        ]}
      />
      <Dialogo abierto={nuevo} titulo="Registrar cobro" alCerrar={() => setNuevo(false)} ancho="max-w-2xl">
        <FormCobro alListo={() => { refrescar(); setNuevo(false); }} />
      </Dialogo>
      <Dialogo abierto={!!ver} titulo={ver ? `Cobro ${ver.numero ?? ''} · ${ver.cliente}` : ''} alCerrar={() => setVer(null)}>
        {ver && (
          <div className="space-y-4 text-sm">
            {anular.isError && <Aviso tipo="error">{mensajeDeError(anular.error)}</Aviso>}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
              <div><dt className="text-texto-suave">Fecha</dt><dd>{fecha(ver.fecha)}</dd></div>
              <div><dt className="text-texto-suave">Forma y cuenta</dt><dd>{ver.formaPago} {ver.cuenta}</dd></div>
              <div><dt className="text-texto-suave">Recibido</dt><dd className="tabular-nums">{numero(ver.recibido)}</dd></div>
              <div><dt className="text-texto-suave">Retenciones</dt><dd className="tabular-nums">IVA {numero(ver.retIva)} · Gan. {numero(ver.retGanancias)} · SUSS {numero(ver.retSuss)} · IIBB {numero(ver.retIibb)}</dd></div>
            </dl>
            <ul className="divide-y divide-linea rounded border border-linea">
              {ver.aplicaciones.map((a) => <li key={a.comprobanteId} className="flex justify-between px-3 py-1.5"><span>{a.numero}</span><span className="tabular-nums">{numero(a.importe)}</span></li>)}
            </ul>
            {puede('ventas:aprobar') && !ver.anulado && !ver.historico && <div className="flex justify-end"><Boton variante="peligro" ocupado={anular.isPending} onClick={() => anular.mutate(ver.id)}>Anular cobro</Boton></div>}
          </div>
        )}
      </Dialogo>
    </>
  );
}

function FormCobro({ alListo }: { alListo: () => void }) {
  const { sociedad } = useSesion();
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const clientes = useQuery({ queryKey: ['ventas-clientes'], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const [d, setD] = useState({ clienteId: '', numero: '', fecha: hoyIso(), formaPago: 'Transferencia', cuentaTesoreriaId: '', recibido: '', retIva: '', retGanancias: '', retSuss: '', retIibb: '', observaciones: '' });
  const [aplic, setAplic] = useState<Record<string, string>>({});
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const cc = useQuery({ queryKey: ['ventas-cc', d.clienteId], enabled: !!d.clienteId, queryFn: () => api<CuentaCorriente>(`/ventas/cuenta-corriente/${d.clienteId}`) });
  const n = (v: string) => Number(v.replace(',', '.')) || 0;
  const cancela = n(d.recibido) + n(d.retIva) + n(d.retGanancias) + n(d.retSuss) + n(d.retIibb);
  const aplicado = Object.values(aplic).reduce((a, v) => a + n(v), 0);
  const abiertas = useMemo(() => (cc.data?.facturasAbiertas ?? []).filter((f) => Number(f.saldo) > 0), [cc.data]);
  // Se factura en dólares y el cliente paga en pesos al BNA vendedor del día anterior al pago
  const diaAnterior = useMemo(() => {
    const f = new Date(`${d.fecha}T12:00:00Z`);
    f.setUTCDate(f.getUTCDate() - 1);
    return f.toISOString().slice(0, 10);
  }, [d.fecha]);
  const enDolares = abiertas.some((f) => f.moneda === 'USD');
  const tc = useQuery({ queryKey: ['tc-vigente', 'USD', 'ARS', diaAnterior], enabled: enDolares && /^\d{4}-\d{2}-\d{2}$/.test(d.fecha), queryFn: () => api<{ valor: string; fecha: string } | null>(`/tipo-cambio/vigente?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR&fecha=${diaAnterior}`) });
  const tcValor = tc.data ? Number(tc.data.valor) : null;
  const esperado = (f: CuentaCorriente['facturasAbiertas'][number]) => (f.moneda === 'USD' && tcValor ? Math.round(Number(f.pendienteMoneda) * tcValor * 100) / 100 : Number(f.saldo));
  const totalEsperado = abiertas.reduce((a, f) => a + esperado(f), 0);
  // Diferencia de cambio: lo aplicado a cada factura en dólares contra su saldo en pesos al tipo de cambio de la factura
  const difCambio = abiertas.filter((f) => f.moneda === 'USD' && n(aplic[f.id] ?? '') > 0).reduce((a, f) => a + n(aplic[f.id]) - Number(f.saldo), 0);
  const difNeto = Math.round((difCambio / 1.21) * 100) / 100;

  /** Reparte lo que cancela el cobro entre las facturas abiertas, de la más vieja a la más nueva. */
  const repartir = () => {
    let resto = cancela;
    const r: Record<string, string> = {};
    for (const f of [...abiertas].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      if (resto <= 0) break;
      const v = Math.min(resto, Number(f.saldo));
      r[f.id] = v.toFixed(2);
      resto -= v;
    }
    if (resto > 0.01 && abiertas.length) {
      const ultima = [...abiertas].sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1)!;
      r[ultima.id] = (n(r[ultima.id] ?? '0') + resto).toFixed(2); // lo que sobra es diferencia de cambio a favor
    }
    setAplic(r);
  };

  const m = useMutation({
    mutationFn: () =>
      api('/ventas/cobros', {
        cuerpo: { ...d, recibido: n(d.recibido), retIva: n(d.retIva), retGanancias: n(d.retGanancias), retSuss: n(d.retSuss), retIibb: n(d.retIibb), aplicaciones: Object.entries(aplic).filter(([, v]) => n(v) > 0).map(([comprobanteId, v]) => ({ comprobanteId, importe: n(v) })) },
      }),
    onSuccess: alListo,
  });

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2">
          <Campo etiqueta="Cliente">
            <Selector {...set('clienteId')} onChange={(e) => { setD({ ...d, clienteId: e.target.value }); setAplic({}); }} required>
              <option value="">Elegí un cliente</option>
              {clientes.data?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </Selector>
          </Campo>
        </div>
        <Campo etiqueta="Fecha"><Entrada type="date" {...set('fecha')} required /></Campo>
        <Campo etiqueta="Recibo"><Entrada {...set('numero')} /></Campo>
        <Campo etiqueta="Forma de pago"><Selector {...set('formaPago')}><option>Transferencia</option><option>Cheque</option><option>E-cheq</option><option>Efectivo</option><option>Depósito</option></Selector></Campo>
        <Campo etiqueta="Entró en"><Selector {...set('cuentaTesoreriaId')} required><option value="">Elegí la cuenta</option>{cuentas.data?.filter((c) => c.activo && c.moneda === 'ARS' && c.tipo !== 'inversion').map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
        <div className="col-span-2"><Campo etiqueta="Recibido en el banco ($)"><Entrada inputMode="decimal" {...set('recibido')} required /></Campo></div>
      </div>
      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-medium">Retenciones que practicó el cliente</legend>
        <Campo etiqueta="IVA"><Entrada inputMode="decimal" {...set('retIva')} /></Campo>
        <Campo etiqueta="Ganancias"><Entrada inputMode="decimal" {...set('retGanancias')} /></Campo>
        <Campo etiqueta="SUSS"><Entrada inputMode="decimal" {...set('retSuss')} /></Campo>
        <Campo etiqueta="Ingresos brutos"><Entrada inputMode="decimal" {...set('retIibb')} /></Campo>
      </fieldset>
      {d.clienteId && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium">Aplicar a facturas</h3>
            <span className="flex gap-4">
              {abiertas.length > 0 && <button type="button" onClick={() => setAplic(Object.fromEntries(abiertas.map((f) => [f.id, esperado(f).toFixed(2)])))} className="text-sm text-tinta hover:underline">Cobrar todo al TC del día anterior</button>}
              {abiertas.length > 0 && cancela > 0 && <button type="button" onClick={repartir} className="text-sm text-tinta hover:underline">Repartir lo cobrado</button>}
            </span>
          </div>
          {abiertas.length ? (
            <ul className="divide-y divide-linea rounded border border-linea text-sm">
              {abiertas.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span>{f.numero} <span className="text-texto-suave">· {fecha(f.fecha)}</span> <Insignia tono={ESTADO_FACTURA[f.estado].tono}>{ESTADO_FACTURA[f.estado].texto}</Insignia></span>
                  <span className="flex items-center gap-2"><span className="text-right text-xs text-texto-suave tabular-nums">{f.moneda === 'USD' ? <>USD {numero(f.pendienteMoneda)}{tcValor && <> × {numero(tcValor)} = <b className="text-texto">$ {numero(esperado(f))}</b></>}</> : <>saldo {numero(f.saldo)}</>}</span><Entrada className="w-32 text-right" inputMode="decimal" value={aplic[f.id] ?? ''} onChange={(e) => setAplic({ ...aplic, [f.id]: e.target.value })} aria-label={`Aplicar a ${f.numero}`} /></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-texto-suave">Este cliente no tiene facturas con saldo.</p>
          )}
          {enDolares && (
            <p className="mt-2 text-xs text-texto-suave">
              {tc.data ? <>A cobrar en total: <b>$ {numero(totalEsperado)}</b> (BNA vendedor del {fecha(tc.data.fecha)}, día anterior al pago). Lo que cobres de más queda como diferencia de cambio para emitir la nota de débito.</> : 'No hay cotización BNA cargada para el día anterior al pago: cargala en Tipo de cambio.'}
            </p>
          )}
        </section>
      )}
      {Math.abs(difCambio) >= 1 && (
        <Aviso tipo="info">
          Diferencia de cambio de <b>$ {numero(Math.abs(difCambio))}</b>: hay que emitir una <b>nota de {difCambio > 0 ? 'débito' : 'crédito'}</b> al cliente por neto $ {numero(Math.abs(difNeto))} + IVA 21 % $ {numero(Math.abs(difCambio) - Math.abs(difNeto))}.
        </Aviso>
      )}
      <div className="flex items-center justify-between text-sm">
        <span className="tabular-nums text-texto-suave">Cancela {numero(cancela)} · aplicado {numero(aplicado)}{Math.abs(cancela - aplicado) > 0.01 && aplicado > 0 && <span className="text-atencion"> · sin aplicar {numero(cancela - aplicado)}</span>}</span>
        <Boton type="submit" ocupado={m.isPending}>Guardar cobro</Boton>
      </div>
    </form>
  );
}
