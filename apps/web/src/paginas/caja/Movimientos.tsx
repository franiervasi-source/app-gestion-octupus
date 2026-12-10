import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { type CuentaTesoreria, type FilaExtracto, leerExtracto, type Movimiento, nombreRubro, type Rubro } from '../../lib/caja';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

/** Movimientos de bancos y cajas, con su rubro del EERR. Lo que no se pudo clasificar solo queda resaltado. */
export function Movimientos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const [f, setF] = useState({ cuentaId: '', desde: '', hasta: '', sinClasificar: false, q: '' });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dialogo, setDialogo] = useState<'importar' | 'clasificar' | 'nuevo' | null>(null);
  const editable = puede('caja:editar');
  const cuentas = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const rubros = useQuery({ queryKey: ['gestion-rubros'], queryFn: () => api<Rubro[]>('/gestion/rubros') });
  const qs = new URLSearchParams({ ...(f.cuentaId && { cuentaId: f.cuentaId }), ...(f.desde && { desde: f.desde }), ...(f.hasta && { hasta: f.hasta }), ...(f.q && { q: f.q }), sinClasificar: f.sinClasificar ? 'si' : 'no' });
  const movs = useQuery({ queryKey: ['caja-movs', sociedad?.id, qs.toString()], queryFn: () => api<Movimiento[]>(`/caja/movimientos?${qs}`) });
  const pendientes = useQuery({ queryKey: ['caja-pendientes', sociedad?.id], queryFn: () => api<Movimiento[]>('/caja/movimientos?sinClasificar=si') });
  const rubroDe = useMemo(() => new Map((rubros.data ?? []).map((r) => [r.id, r])), [rubros.data]);
  const cuentaDe = useMemo(() => new Map((cuentas.data ?? []).map((c) => [c.id, c])), [cuentas.data]);
  const refrescar = () => { setSel(new Set()); qc.invalidateQueries({ predicate: (q) => ['caja-cuentas', 'caja-movs', 'caja-pendientes', 'gestion-rubros', 'caja-reglas'].includes(String(q.queryKey[0])) }); };
  const aceptar = useMutation({ mutationFn: (x: { ids: string[]; rubroId: string }) => api('/caja/movimientos/clasificar', { cuerpo: { ids: x.ids, rubroId: x.rubroId } }), onSuccess: refrescar });
  const lista = movs.data ?? [];
  const todos = lista.length > 0 && lista.every((m) => sel.has(m.id));
  const conSugerencia = lista.filter((m) => !m.rubroId && m.sugerencia);

  return (
    <>
      <Encabezado
        titulo="Caja y bancos"
        descripcion="Los movimientos de cada banco y caja con su rubro del EERR. Al importar un extracto, lo que se parece a movimientos anteriores se clasifica solo."
        acciones={editable && (<><Boton variante="secundario" onClick={() => setDialogo('nuevo')}>Movimiento manual</Boton><Boton onClick={() => setDialogo('importar')}>Importar extracto</Boton></>)}
      />
      <div className="mb-5 flex gap-3 overflow-x-auto pb-1">
        {cuentas.data?.filter((c) => c.activo).map((c) => (
          <button key={c.id} type="button" onClick={() => setF({ ...f, cuentaId: f.cuentaId === c.id ? '' : c.id })} aria-pressed={f.cuentaId === c.id} className={`min-w-[10rem] rounded-lg border bg-white px-3 py-2.5 text-left ${f.cuentaId === c.id ? 'border-tinta ring-1 ring-tinta' : 'border-linea hover:border-tinta/40'}`}>
            <span className="block text-xs text-texto-suave">{c.nombre}</span>
            <span className={`block text-lg font-semibold tabular-nums ${Number(c.saldo) < 0 ? 'text-negativo' : ''}`}>{c.moneda === 'ARS' ? '$' : c.moneda} {numero(c.saldo, 0)}</span>
            <span className="text-xs text-texto-suave">{c.ultimoMovimiento ? `al ${fecha(c.ultimoMovimiento)}` : 'sin movimientos'}</span>
          </button>
        ))}
      </div>
      {(pendientes.data?.length ?? 0) > 0 && !f.sinClasificar && (
        <div className="mb-4"><Aviso tipo="atencion">Hay <b>{pendientes.data!.length}</b> movimientos sin rubro: no cuentan en el EERR. <button type="button" className="font-medium underline" onClick={() => setF({ ...f, sinClasificar: true })}>Verlos</button></Aviso></div>
      )}
      {aceptar.isError && <div className="mb-4"><Aviso tipo="error">{mensajeDeError(aceptar.error)}</Aviso></div>}
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-56"><Campo etiqueta="Buscar"><Entrada value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Concepto o detalle" /></Campo></div>
        <Campo etiqueta="Desde"><Entrada type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
        <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.sinClasificar} onChange={(e) => setF({ ...f, sinClasificar: e.target.checked })} /> Solo sin rubro</label>
        <div className="mb-1 ml-auto flex gap-2">
          {editable && conSugerencia.length > 0 && <Boton variante="secundario" ocupado={aceptar.isPending} onClick={() => { const g = new Map<string, string[]>(); conSugerencia.forEach((m) => g.set(m.sugerencia!.rubroId, [...(g.get(m.sugerencia!.rubroId) ?? []), m.id])); g.forEach((ids, rubroId) => aceptar.mutate({ ids, rubroId })); }}>Aceptar {conSugerencia.length} sugerencias</Boton>}
          {editable && sel.size > 0 && <Boton onClick={() => setDialogo('clasificar')}>Clasificar {sel.size}</Boton>}
        </div>
      </div>
      {!lista.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">{movs.isLoading ? 'Cargando…' : 'No hay movimientos con estos filtros. Importá un extracto para empezar.'}</div>
      ) : (
        <div className="overflow-x-auto rounded border border-linea bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-linea bg-superficie/60 text-left text-texto-suave">
                {editable && <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Elegir todos" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(lista.map((m) => m.id)))} /></th>}
                <th className="px-3 py-2 font-medium">Fecha</th>
                <th className="px-3 py-2 font-medium">Cuenta</th>
                <th className="px-3 py-2 font-medium">Concepto</th>
                <th className="px-3 py-2 text-right font-medium">Importe</th>
                <th className="px-3 py-2 font-medium">Rubro</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.id} className={`border-b border-linea last:border-0 ${!m.rubroId ? 'bg-atencion-fondo/40' : ''}`}>
                  {editable && <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Elegir ${m.concepto}`} checked={sel.has(m.id)} onChange={() => { const s = new Set(sel); if (s.has(m.id)) s.delete(m.id); else s.add(m.id); setSel(s); }} /></td>}
                  <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{fecha(m.fecha)}</td>
                  <td className="px-3 py-1.5">{cuentaDe.get(m.cuentaTesoreriaId)?.nombre}</td>
                  <td className="px-3 py-1.5">{m.concepto}{(m.detalle || m.nota) && <span className="block max-w-md truncate text-xs text-texto-suave" title={`${m.detalle ?? ''} ${m.nota ?? ''}`}>{m.detalle} {m.nota}</span>}</td>
                  <td className={`whitespace-nowrap px-3 py-1.5 text-right tabular-nums ${Number(m.importe) < 0 ? '' : 'text-positivo'}`}>{numero(m.importe)}</td>
                  <td className="px-3 py-1.5">
                    {m.rubroId ? (
                      <span className="text-texto-suave">{nombreRubro(rubroDe.get(m.rubroId))}</span>
                    ) : m.sugerencia ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-texto-suave">¿{nombreRubro(rubroDe.get(m.sugerencia.rubroId))}?</span>
                        {editable && <button type="button" className="text-xs font-medium text-tinta hover:underline" onClick={() => aceptar.mutate({ ids: [m.id], rubroId: m.sugerencia!.rubroId })}>Aceptar</button>}
                      </span>
                    ) : (
                      <span className="text-xs text-atencion">Sin rubro</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista.length >= 1000 && <p className="mt-2 text-xs text-texto-suave">Se muestran los 1.000 más recientes. Usá las fechas para ver otros.</p>}
      <Dialogo abierto={dialogo === 'importar'} titulo="Importar extracto o planilla de movimientos" alCerrar={() => setDialogo(null)} ancho="max-w-xl">
        <Importar cuentas={cuentas.data ?? []} alListo={refrescar} />
      </Dialogo>
      <Dialogo abierto={dialogo === 'clasificar'} titulo={`Clasificar ${sel.size} movimientos`} alCerrar={() => setDialogo(null)}>
        <Clasificar movs={lista.filter((m) => sel.has(m.id))} rubros={rubros.data ?? []} alListo={() => { refrescar(); setDialogo(null); }} />
      </Dialogo>
      <Dialogo abierto={dialogo === 'nuevo'} titulo="Movimiento manual" alCerrar={() => setDialogo(null)}>
        <NuevoMovimiento cuentas={cuentas.data ?? []} rubros={rubros.data ?? []} alListo={() => { refrescar(); setDialogo(null); }} />
      </Dialogo>
    </>
  );
}

export function SelectorRubro({ rubros, value, onChange, requerido }: { rubros: Rubro[]; value: string; onChange: (v: string) => void; requerido?: boolean }) {
  const cats = [...new Set(rubros.filter((r) => r.activo).map((r) => r.categoria))];
  return (
    <Selector value={value} onChange={(e) => onChange(e.target.value)} required={requerido}>
      <option value="">Elegí el rubro</option>
      {cats.map((c) => (
        <optgroup key={c} label={c}>
          {rubros.filter((r) => r.categoria === c && r.activo).map((r) => <option key={r.id} value={r.id}>{r.subcategoria}</option>)}
        </optgroup>
      ))}
    </Selector>
  );
}

function Clasificar({ movs, rubros, alListo }: { movs: Movimiento[]; rubros: Rubro[]; alListo: () => void }) {
  const [rubroId, setRubroId] = useState('');
  const comun = movs.length ? movs[0].concepto.replace(/[\d/.-]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
  const [regla, setRegla] = useState({ crear: false, patron: comun, signo: movs.every((m) => Number(m.importe) < 0) ? 'egreso' : movs.every((m) => Number(m.importe) > 0) ? 'ingreso' : 'ambos' });
  const m = useMutation({ mutationFn: () => api('/caja/movimientos/clasificar', { cuerpo: { ids: movs.map((x) => x.id), rubroId, ...(regla.crear ? { regla: { patron: regla.patron, signo: regla.signo } } : {}) } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Rubro"><SelectorRubro rubros={rubros} value={rubroId} onChange={setRubroId} requerido /></Campo>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={regla.crear} onChange={(e) => setRegla({ ...regla, crear: e.target.checked })} /> Clasificar así los próximos que contengan este texto</label>
      {regla.crear && (
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2"><Campo etiqueta="Texto"><Entrada value={regla.patron} onChange={(e) => setRegla({ ...regla, patron: e.target.value })} /></Campo></div>
          <Campo etiqueta="Cuando"><Selector value={regla.signo} onChange={(e) => setRegla({ ...regla, signo: e.target.value })}><option value="egreso">Sale plata</option><option value="ingreso">Entra plata</option><option value="ambos">Siempre</option></Selector></Campo>
        </div>
      )}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending} disabled={!rubroId}>Clasificar</Boton></div>
    </form>
  );
}

function Importar({ cuentas, alListo }: { cuentas: CuentaTesoreria[]; alListo: () => void }) {
  const [filas, setFilas] = useState<FilaExtracto[] | null>(null);
  const [cuenta, setCuenta] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api<{ nuevos: number; repetidos: number; clasificadosSolos: number; sinClasificar: number; cuentasNuevas: string[] }>('/caja/importar', { cuerpo: { filas } }), onSuccess: alListo });
  const leer = async (f: File, porDefecto: string) => {
    setError(null);
    setFilas(null);
    m.reset();
    try {
      const { default: leerExcel, readSheetNames } = await import('read-excel-file');
      const hojas = await readSheetNames(f);
      const orden = [...hojas].sort((a, b) => Number(/movim|extract/i.test(b)) - Number(/movim|extract/i.test(a)));
      for (const hoja of orden) {
        const r = leerExtracto((await leerExcel(f, { sheet: hoja })) as unknown[][], porDefecto);
        if (r.length) return setFilas(r);
      }
      setError('No encontré una hoja con columnas Fecha y Crédito/Débito o Importe. Si el extracto no dice de qué banco es, elegí la cuenta antes.');
    } catch {
      setError('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).');
    }
  };
  const total = (filas ?? []).reduce((a, x) => a + x.importe, 0);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-texto-suave">Sirve la hoja "Movimientos" del Excel de EERR (con Banco, Categoría y Subcategoría) o el extracto descargado del banco. Lo que ya estaba cargado no se duplica.</p>
      <Campo etiqueta="Cuenta, si el archivo no la trae">
        <Selector value={cuenta} onChange={(e) => { setCuenta(e.target.value); if (archivo) leer(archivo, e.target.value); }}>
          <option value="">La dice el archivo (columna Banco)</option>
          {cuentas.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
        </Selector>
      </Campo>
      <input type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setArchivo(f); leer(f, cuenta); } }} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {m.data ? (
        <Aviso tipo="ok">
          Listo: {m.data.nuevos} movimientos nuevos{m.data.repetidos > 0 && ` (${m.data.repetidos} ya estaban)`}. {m.data.clasificadosSolos > 0 && `${m.data.clasificadosSolos} se clasificaron solos. `}
          {m.data.sinClasificar > 0 && `${m.data.sinClasificar} quedaron sin rubro para revisar. `}
          {m.data.cuentasNuevas.length > 0 && `Se crearon las cuentas ${m.data.cuentasNuevas.join(', ')}.`}
        </Aviso>
      ) : (
        filas && (
          <>
            <p>Encontré <b>{filas.length}</b> movimientos de {[...new Set(filas.map((x) => x.cuenta))].join(', ')}, del {fecha(filas.map((x) => x.fecha).sort()[0])} al {fecha(filas.map((x) => x.fecha).sort().at(-1))}. Neto: $ {numero(total)}. {filas.filter((x) => x.categoria).length > 0 && `${filas.filter((x) => x.categoria).length} ya traen categoría.`}</p>
            <div className="flex justify-end"><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar {filas.length} movimientos</Boton></div>
          </>
        )
      )}
    </div>
  );
}

function NuevoMovimiento({ cuentas, rubros, alListo }: { cuentas: CuentaTesoreria[]; rubros: Rubro[]; alListo: () => void }) {
  const [d, setD] = useState({ cuentaTesoreriaId: cuentas[0]?.id ?? '', fecha: hoyIso(), concepto: '', sentido: 'egreso', importe: '', rubroId: '', nota: '' });
  const m = useMutation({ mutationFn: () => api('/caja/movimientos', { cuerpo: { cuentaTesoreriaId: d.cuentaTesoreriaId, fecha: d.fecha, concepto: d.concepto, importe: (d.sentido === 'egreso' ? -1 : 1) * Number(d.importe.replace(',', '.')), rubroId: d.rubroId || null, nota: d.nota || null } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cuenta"><Selector value={d.cuentaTesoreriaId} onChange={(e) => setD({ ...d, cuentaTesoreriaId: e.target.value })}>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
        <Campo etiqueta="Fecha"><Entrada type="date" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} /></Campo>
        <Campo etiqueta="Sentido"><Selector value={d.sentido} onChange={(e) => setD({ ...d, sentido: e.target.value })}><option value="egreso">Sale plata</option><option value="ingreso">Entra plata</option></Selector></Campo>
        <Campo etiqueta="Importe"><Entrada inputMode="decimal" value={d.importe} onChange={(e) => setD({ ...d, importe: e.target.value })} required /></Campo>
      </div>
      <Campo etiqueta="Concepto"><Entrada value={d.concepto} onChange={(e) => setD({ ...d, concepto: e.target.value })} required placeholder="Ej. Pago limpieza" /></Campo>
      <Campo etiqueta="Rubro"><SelectorRubro rubros={rubros} value={d.rubroId} onChange={(v) => setD({ ...d, rubroId: v })} /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}

