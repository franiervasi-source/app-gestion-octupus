import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { moneda, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { type Comprobante, type CuotaTablero, ESTADO_CUOTA, ESTADO_FACTURA, type EstadoCuota, etiquetaMes, type FilaGantt, leerGantt, ORDEN_CUOTA, type Tablero } from '../../lib/ventas';
import { FormComprobante } from './FormComprobante';
import { FormContrato } from './FormContrato';

const sumarMeses = (periodo: string, n: number) => {
  const d = new Date(`${periodo.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

/** Reemplazo del Tablero de facturación: cada servicio por mes, con el estado de su cuota. */
export function PlanFacturacion() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const t = useQuery({ queryKey: ['ventas-tablero'], queryFn: () => api<Tablero>('/ventas/tablero') });
  const [filtro, setFiltro] = useState<{ estado: EstadoCuota | ''; cliente: string; pais: string; q: string }>({ estado: '', cliente: '', pais: '', q: '' });
  const [ventana, setVentana] = useState(0); // desplazamiento en meses
  const [cuota, setCuota] = useState<CuotaTablero | null>(null);
  const [importar, setImportar] = useState(false);
  const [contrato, setContrato] = useState<{ clienteId?: string; servicioId?: string } | null>(null);
  const editable = puede('ventas:editar');
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('ventas') });

  const hoy = t.data?.hoy ?? new Date().toISOString().slice(0, 10);
  const meses = useMemo(() => Array.from({ length: 12 }, (_, i) => sumarMeses(hoy, i - 3 + ventana)), [hoy, ventana]);
  const filtradas = useMemo(
    () =>
      (t.data?.cuotas ?? []).filter(
        (c) => (!filtro.cliente || c.clienteId === filtro.cliente) && (!filtro.pais || c.pais === filtro.pais) && (!filtro.q || `${c.cliente} ${c.servicio}`.toLowerCase().includes(filtro.q.toLowerCase())),
      ),
    [t.data, filtro.cliente, filtro.pais, filtro.q],
  );
  const lineas = useMemo(() => {
    const m = new Map<string, { clave: string; cliente: string; servicio: string; pais: string; cuotas: Map<string, CuotaTablero> }>();
    for (const c of filtradas) {
      const k = c.servicioId;
      if (!m.has(k)) m.set(k, { clave: k, cliente: c.cliente, servicio: c.servicio, pais: c.pais, cuotas: new Map() });
      m.get(k)!.cuotas.set(c.periodo, c);
    }
    return [...m.values()]
      .filter((l) => !filtro.estado || [...l.cuotas.values()].some((c) => c.estado === filtro.estado && meses.includes(c.periodo)))
      .filter((l) => meses.some((mm) => l.cuotas.has(mm)))
      .sort((a, b) => a.cliente.localeCompare(b.cliente) || a.servicio.localeCompare(b.servicio));
  }, [filtradas, filtro.estado, meses]);
  const totalMes = (mm: string) => lineas.reduce((a, l) => a + Number(l.cuotas.get(mm)?.total ?? 0), 0);
  const clientes = useMemo(() => [...new Map((t.data?.cuotas ?? []).map((c) => [c.clienteId, c.cliente])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [t.data]);
  const paises = useMemo(() => [...new Set((t.data?.cuotas ?? []).map((c) => c.pais))].sort(), [t.data]);
  const resumenFiltrado = useMemo(() => {
    const r = Object.fromEntries(ORDEN_CUOTA.map((e) => [e, { cantidad: 0, total: 0 }])) as Record<EstadoCuota, { cantidad: number; total: number }>;
    for (const c of filtradas) {
      r[c.estado].cantidad++;
      r[c.estado].total += Number(c.total ?? 0);
    }
    return r;
  }, [filtradas]);

  return (
    <>
      <Encabezado
        titulo="Plan de facturación"
        descripcion="Lo que hay que facturar a cada cliente mes a mes, y en qué quedó: facturado, cobrado o vencido. Tocá una celda para ver o asignar sus facturas."
        acciones={
          editable && (
            <div className="flex gap-2">
              <Boton onClick={() => setContrato({})}>Nuevo contrato</Boton>
              <Boton variante="secundario" onClick={() => setImportar(true)}>Importar Gantt</Boton>
            </div>
          )
        }
      />
      {t.isError && <Aviso tipo="error">{mensajeDeError(t.error)}</Aviso>}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {ORDEN_CUOTA.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setFiltro((f) => ({ ...f, estado: f.estado === e ? '' : e }))}
            aria-pressed={filtro.estado === e}
            className={`rounded-lg border bg-white px-3 py-2.5 text-left transition-colors ${filtro.estado === e ? 'border-tinta ring-1 ring-tinta' : 'border-linea hover:border-tinta/40'}`}
          >
            <span className="flex items-center gap-1.5 text-xs text-texto-suave"><span className={`h-2 w-2 rounded-full ${ESTADO_CUOTA[e].punto}`} />{ESTADO_CUOTA[e].texto}</span>
            <span className="mt-1 block text-lg font-semibold tabular-nums">{numero(resumenFiltrado[e].total, 0)}</span>
            <span className="text-xs text-texto-suave">{resumenFiltrado[e].cantidad === 1 ? '1 cuota' : `${resumenFiltrado[e].cantidad} cuotas`}</span>
          </button>
        ))}
      </div>

      {!!t.data?.avisos.length && (
        <div className="mb-5">
          <Aviso tipo="atencion">
            <ul className="list-disc space-y-0.5 pl-4">{t.data.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
          </Aviso>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-56"><Campo etiqueta="Buscar"><Entrada value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} placeholder="Cliente o servicio" /></Campo></div>
        <div className="w-56">
          <Campo etiqueta="Cliente">
            <Selector value={filtro.cliente} onChange={(e) => setFiltro({ ...filtro, cliente: e.target.value })}>
              <option value="">Todos</option>
              {clientes.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </Selector>
          </Campo>
        </div>
        {paises.length > 1 && (
          <div className="w-32">
            <Campo etiqueta="País">
              <Selector value={filtro.pais} onChange={(e) => setFiltro({ ...filtro, pais: e.target.value })}>
                <option value="">Todos</option>
                {paises.map((p) => <option key={p}>{p}</option>)}
              </Selector>
            </Campo>
          </div>
        )}
        <div className="ml-auto flex items-center gap-1 text-sm">
          <Boton variante="secundario" onClick={() => setVentana(ventana - 3)} aria-label="Meses anteriores">‹</Boton>
          <span className="px-2 text-texto-suave">{etiquetaMes(meses[0])} a {etiquetaMes(meses[11])}</span>
          <Boton variante="secundario" onClick={() => setVentana(ventana + 3)} aria-label="Meses siguientes">›</Boton>
          {ventana !== 0 && <Boton variante="secundario" onClick={() => setVentana(0)}>Hoy</Boton>}
        </div>
      </div>

      {t.isLoading ? (
        <p className="text-texto-suave">Cargando…</p>
      ) : !lineas.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">
          {(t.data?.cuotas.length ?? 0) === 0 ? 'Todavía no hay plan de facturación. Importá el Gantt de contratos para empezar.' : 'Nada para mostrar con estos filtros en estos meses.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-linea bg-white">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-linea bg-superficie/60 text-left text-texto-suave">
                <th scope="col" className="sticky left-0 z-10 min-w-[15rem] bg-superficie px-3 py-2 font-medium">Cliente y servicio</th>
                {meses.map((mm) => (
                  <th key={mm} scope="col" className={`whitespace-nowrap px-1.5 py-2 text-center font-medium ${mm.slice(0, 7) === hoy.slice(0, 7) ? 'text-tinta' : ''}`}>{etiquetaMes(mm)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineas.map((l, i) => (
                <tr key={l.clave} className="border-b border-linea last:border-0">
                  <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-normal">
                    {(i === 0 || lineas[i - 1].cliente !== l.cliente) && <span className="block font-medium">{l.cliente} {paises.length > 1 && <span className="text-xs text-texto-suave">{l.pais}</span>}</span>}
                    <span className="block max-w-[18rem] truncate text-xs text-texto-suave" title={l.servicio}>{l.servicio}</span>
                  </th>
                  {meses.map((mm) => {
                    const c = l.cuotas.get(mm);
                    if (!c) return <td key={mm} className="px-1 py-1" />;
                    const atenuada = filtro.estado && c.estado !== filtro.estado;
                    return (
                      <td key={mm} className="px-1 py-1">
                        <button
                          type="button"
                          onClick={() => setCuota(c)}
                          title={`${ESTADO_CUOTA[c.estado].texto}${c.facturas.length ? ' · ' + c.facturas.map((f) => f.numero).join(', ') : ''}`}
                          className={`block w-full min-w-[4.5rem] rounded px-1.5 py-1 text-right text-xs tabular-nums ${ESTADO_CUOTA[c.estado].clase} ${atenuada ? 'opacity-30' : ''} hover:ring-2 hover:ring-tinta/40`}
                        >
                          {c.total ? numero(c.total, 0) : '—'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-t-2 border-linea bg-superficie/60 font-medium">
                <th scope="row" className="sticky left-0 z-10 bg-superficie px-3 py-2 text-left">Total del mes</th>
                {meses.map((mm) => <td key={mm} className="px-2 py-2 text-right text-xs tabular-nums">{numero(totalMes(mm), 0)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-texto-suave">Importes de las cuotas en la moneda del plan (USD), IVA incluido.</p>

      <Dialogo abierto={!!cuota} titulo={cuota ? `${cuota.cliente} · ${etiquetaMes(cuota.periodo)}` : ''} alCerrar={() => setCuota(null)} ancho="max-w-2xl">
        {cuota && <DetalleCuota cuota={cuota} editable={editable} alCambiar={() => { refrescar(); setCuota(null); }} alSumarCuotas={() => { setContrato({ clienteId: cuota.clienteId, servicioId: cuota.servicioId }); setCuota(null); }} />}
      </Dialogo>
      <Dialogo abierto={contrato !== null} titulo={contrato?.servicioId ? 'Sumar cuotas al servicio' : 'Nuevo contrato'} alCerrar={() => setContrato(null)} ancho="max-w-2xl">
        {contrato && <FormContrato inicial={contrato} alListo={() => { refrescar(); setContrato(null); }} />}
      </Dialogo>
      <Dialogo abierto={importar} titulo="Importar el Gantt de contratos" alCerrar={() => setImportar(false)} ancho="max-w-xl">
        <ImportarGantt alListo={() => { refrescar(); }} />
      </Dialogo>
    </>
  );
}

function DetalleCuota({ cuota, editable, alCambiar, alSumarCuotas }: { cuota: CuotaTablero; editable: boolean; alCambiar: () => void; alSumarCuotas: () => void }) {
  const comps = useQuery({ queryKey: ['ventas-comprobantes'], queryFn: () => api<Comprobante[]>('/ventas/comprobantes') });
  const [modo, setModo] = useState<'ver' | 'factura' | 'monto' | 'mes' | 'borrar'>('ver');
  const [nuevoMes, setNuevoMes] = useState(cuota.periodo.slice(0, 7));
  const [elegida, setElegida] = useState('');
  const [monto, setMonto] = useState({ neto: cuota.neto ?? '', iva: cuota.iva ?? '' });
  const asignadas = cuota.facturas.map((f) => f.id);
  const libres = (comps.data ?? []).filter((c) => c.clienteId === cuota.clienteId && c.tipo === 'FC' && !c.anulado && !asignadas.includes(c.id));
  const asignar = useMutation({ mutationFn: (ids: string[]) => api(`/ventas/cuotas/${cuota.id}/comprobantes`, { metodo: 'PUT', cuerpo: { comprobantes: ids } }), onSuccess: alCambiar });
  const moverMes = useMutation({ mutationFn: () => api(`/ventas/cuotas/${cuota.id}`, { metodo: 'PATCH', cuerpo: { periodo: `${nuevoMes}-01` } }), onSuccess: alCambiar });
  const borrar = useMutation({ mutationFn: () => api(`/ventas/cuotas/${cuota.id}`, { metodo: 'DELETE' }), onSuccess: alCambiar });
  const editarMonto = useMutation({ mutationFn: () => api(`/ventas/cuotas/${cuota.id}`, { metodo: 'PATCH', cuerpo: { neto: Number(monto.neto), iva: Number(monto.iva || 0), total: Number(monto.neto) + Number(monto.iva || 0) } }), onSuccess: alCambiar });

  if (modo === 'factura') return <FormComprobante inicial={{ clienteId: cuota.clienteId, cuotas: [cuota.id], neto: cuota.neto ?? '', iva: cuota.iva ?? '', moneda: cuota.moneda, detalle: cuota.servicio }} alListo={alCambiar} />;

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <div className="col-span-2"><dt className="text-texto-suave">Servicio</dt><dd>{cuota.servicio}</dd></div>
        <div><dt className="text-texto-suave">Total</dt><dd className="tabular-nums">{cuota.total ? moneda(cuota.total, cuota.moneda) : 'Sin monto'}</dd></div>
        <div><dt className="text-texto-suave">Estado</dt><dd><span className={`rounded px-2 py-0.5 text-xs font-medium ${ESTADO_CUOTA[cuota.estado].clase}`}>{ESTADO_CUOTA[cuota.estado].texto}</span></dd></div>
      </dl>
      {asignar.isError && <Aviso tipo="error">{mensajeDeError(asignar.error)}</Aviso>}
      <section>
        <h3 className="mb-2 text-sm font-medium">Facturas de esta cuota</h3>
        {cuota.facturas.length ? (
          <ul className="divide-y divide-linea rounded border border-linea">
            {cuota.facturas.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="tabular-nums">{f.numero}</span>
                <span className="flex items-center gap-3">
                  <Insignia tono={ESTADO_FACTURA[f.estado].tono}>{ESTADO_FACTURA[f.estado].texto}</Insignia>
                  {Number(f.saldo) > 1 && <span className="text-xs text-texto-suave tabular-nums">saldo {numero(f.saldo)}</span>}
                  {editable && <button type="button" className="text-xs text-negativo hover:underline" onClick={() => asignar.mutate(asignadas.filter((x) => x !== f.id))}>Quitar</button>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-texto-suave">Sin factura asignada.</p>
        )}
      </section>
      {editable && (
        <div className="space-y-3 border-t border-linea pt-4">
          {libres.length > 0 && (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Campo etiqueta="Asignar una factura ya cargada">
                  <Selector value={elegida} onChange={(e) => setElegida(e.target.value)}>
                    <option value="">Elegí la factura</option>
                    {libres.map((c) => <option key={c.id} value={c.id}>{c.numero} · {c.fecha} · {moneda(c.total, c.moneda)}</option>)}
                  </Selector>
                </Campo>
              </div>
              <Boton disabled={!elegida} ocupado={asignar.isPending} onClick={() => asignar.mutate([...asignadas, elegida])}>Asignar</Boton>
            </div>
          )}
          {(moverMes.isError || borrar.isError) && <Aviso tipo="error">{mensajeDeError(moverMes.error ?? borrar.error)}</Aviso>}
          {modo === 'mes' ? (
            <form onSubmit={(e) => { e.preventDefault(); moverMes.mutate(); }} className="flex items-end gap-2">
              <Campo etiqueta="Pasar la cuota al mes"><Entrada type="month" value={nuevoMes} onChange={(e) => setNuevoMes(e.target.value)} required /></Campo>
              <Boton type="submit" ocupado={moverMes.isPending}>Mover</Boton>
              <Boton type="button" variante="texto" onClick={() => setModo('ver')}>Cancelar</Boton>
            </form>
          ) : modo === 'borrar' ? (
            <div className="flex flex-wrap items-center gap-2 rounded border border-negativo/40 bg-negativo/5 p-3 text-sm">
              <span className="flex-1">¿Sacar esta cuota del plan? Queda registrado en la auditoría.</span>
              <Boton variante="peligro" ocupado={borrar.isPending} onClick={() => borrar.mutate()}>Sí, borrar la cuota</Boton>
              <Boton variante="texto" onClick={() => setModo('ver')}>No</Boton>
            </div>
          ) : modo === 'monto' ? (
            <form onSubmit={(e) => { e.preventDefault(); editarMonto.mutate(); }} className="flex items-end gap-2">
              <Campo etiqueta="Neto"><Entrada value={monto.neto} onChange={(e) => setMonto({ ...monto, neto: e.target.value })} inputMode="decimal" /></Campo>
              <Campo etiqueta="IVA"><Entrada value={monto.iva} onChange={(e) => setMonto({ ...monto, iva: e.target.value })} inputMode="decimal" /></Campo>
              <Boton type="submit" ocupado={editarMonto.isPending}>Guardar</Boton>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Boton onClick={() => setModo('factura')}>Registrar factura</Boton>
              <Boton variante="secundario" onClick={() => setModo('monto')}>Cambiar monto</Boton>
              <Boton variante="secundario" onClick={() => setModo('mes')}>Cambiar mes</Boton>
              <Boton variante="secundario" onClick={alSumarCuotas}>Sumar cuotas al servicio</Boton>
              {cuota.facturas.length === 0 && <Boton variante="texto" onClick={() => setModo('borrar')}>Borrar cuota</Boton>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ImportarGantt({ alListo }: { alListo: () => void }) {
  const archivo = useRef<HTMLInputElement>(null);
  const [filas, setFilas] = useState<FilaGantt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api<{ clientesNuevos: number; serviciosNuevos: number; cuotasNuevas: number; cuotasActualizadas: number; sinSociedad: string[] }>('/ventas/importar-gantt', { cuerpo: { filas, moneda: 'USD' } }), onSuccess: alListo });

  const leer = async (f: File) => {
    setError(null);
    setFilas(null);
    m.reset();
    try {
      const { default: leerExcel, readSheetNames } = await import('read-excel-file');
      for (const hoja of await readSheetNames(f)) {
        const r = leerGantt((await leerExcel(f, { sheet: hoja })) as unknown[][]);
        if (r.length) return setFilas(r);
      }
      setError('No encontré una hoja con las columnas Cliente y Periodo facturado.');
    } catch {
      setError('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).');
    }
  };

  return (
    <div className="space-y-4 text-sm">
      <p className="text-texto-suave">Elegí el Excel del Gantt de contratos. Se leen las columnas País, Cliente, Detalle Fc., Periodo facturado, Monto, IVA y Total. Los clientes y servicios que no existan se crean; las cuotas que ya estaban se actualizan. Se puede importar las veces que haga falta.</p>
      <input ref={archivo} type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {m.data ? (
        <Aviso tipo="ok">
          Listo: {m.data.clientesNuevos} clientes nuevos, {m.data.serviciosNuevos} servicios nuevos, {m.data.cuotasNuevas} cuotas nuevas y {m.data.cuotasActualizadas} actualizadas.
          {m.data.sinSociedad.length > 0 && ` No se cargaron las filas de ${m.data.sinSociedad.join(', ')} porque no hay una sociedad activa de ese país.`}
        </Aviso>
      ) : (
        filas && (
          <>
            <p>
              Encontré <b>{filas.length}</b> cuotas de <b>{new Set(filas.map((f) => f.cliente.replace(/\s+/g, ' ').trim())).size}</b> clientes, de {etiquetaMes(filas.map((f) => f.periodo).sort()[0])} a {etiquetaMes(filas.map((f) => f.periodo).sort().at(-1)!)}.
            </p>
            <div className="flex justify-end"><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar {filas.length} cuotas</Boton></div>
          </>
        )
      )}
    </div>
  );
}
