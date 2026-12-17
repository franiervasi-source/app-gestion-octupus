import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Encabezado, Entrada, Insignia, Selector, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { CATEGORIAS_ERP, leerArchivoErp, leerCarteraProveedores, leerComprobantesAPagar, type ArchivoErp } from '../../lib/erp';
import { fecha, fechaHora, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface CuentaErp { id: string; codigo: string; descripcion: string; tipo: string; categoria: string | null; subcategoria: string | null }
interface Importacion { id: string; tipo: string; archivo: string | null; desde: string; hasta: string; filas: number; totalDebe: string | null; creadoEl: string }
interface Iva { meses: { mes: number; comprobantes: number; gravado: number; noGravado: number; iva: number; total: number }[] }

const NOMBRE_TIPO: Record<string, string> = { diario: 'Libro diario', iva_ventas: 'IVA ventas', iva_compras: 'IVA compras' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const anioActual = new Date().getFullYear();

/** Contabilidad que se exporta del ERP: se sube periódicamente y alimenta el EERR contable. */
export function DatosErp() {
  const { puede, sociedad } = useSesion();
  const editable = puede('contabilidad:editar');
  if (!sociedad) return <Aviso tipo="atencion">Elegí una sociedad arriba a la derecha.</Aviso>;
  return (
    <>
      <Encabezado
        titulo="Datos del ERP"
        descripcion="El libro diario y los libros IVA que exportás de APPLYSYS. Con el diario se arma el EERR contable (lo devengado), que se ve en Gestión al lado del EERR de bancos."
        acciones={<Link to="/gestion?fuente=erp" className="text-sm text-tinta hover:underline">Ver el EERR contable</Link>}
      />
      {editable && <Importar />}
      {puede('contabilidad:aprobar') && <CopiarApplysys />}
      <Historial />
      <Agrupacion editable={editable} />
      <LibrosIva />
    </>
  );
}

function Importar() {
  const qc = useQueryClient();
  const [archivos, setArchivos] = useState<ArchivoErp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hechos, setHechos] = useState<string[]>([]);
  const validos = archivos.filter((a) => a.tipo === 'diario' || a.tipo === 'iva');
  const m = useMutation({
    mutationFn: async () => {
      const res: string[] = [];
      for (const a of validos) {
        if (a.tipo === 'diario') {
          const r = await api<{ lineas: number; reemplazadas: number; cuentasNuevas: number }>('/erp/diario', { cuerpo: { archivo: a.archivo, lineas: a.lineas } });
          res.push(`Libro diario del ${fecha(a.desde)} al ${fecha(a.hasta)}: ${numero(r.lineas, 0)} líneas${r.reemplazadas ? ` (reemplazan ${numero(r.reemplazadas, 0)} de ese período)` : ''}${r.cuentasNuevas ? `, ${r.cuentasNuevas} cuentas nuevas` : ''}.`);
        } else if (a.tipo === 'iva') {
          const r = await api<{ filas: number }>('/erp/iva', { cuerpo: { libro: a.libro, archivo: a.archivo, filas: a.filas } });
          res.push(`IVA ${a.libro} del ${fecha(a.desde)} al ${fecha(a.hasta)}: ${r.filas} comprobantes.`);
        }
      }
      return res;
    },
    onSuccess: (r) => {
      setHechos(r);
      setArchivos([]);
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('erp') || x.queryKey[0] === 'gestion-eerr' });
    },
  });
  const leer = async (lista: FileList) => {
    setError(null);
    setHechos([]);
    m.reset();
    try {
      const { default: leerExcel } = await import('read-excel-file');
      const leidos: ArchivoErp[] = [];
      for (const f of Array.from(lista)) leidos.push(leerArchivoErp(f.name, (await leerExcel(f)) as unknown[][]));
      setArchivos(leidos);
    } catch {
      setError('No se pudo leer algún archivo. Tienen que ser Excel (.xlsx) exportados de APPLYSYS.');
    }
  };
  return (
    <section className="mb-8 rounded-lg border border-linea bg-white p-4">
      <h2 className="mb-1 font-semibold">Subir archivos</h2>
      <p className="mb-3 text-sm text-texto-suave">Podés elegir varios a la vez: Libro Diario, IVA Ventas e IVA Compras. Cada archivo reemplaza lo que había entre su primera y su última fecha, así que se puede volver a subir el mismo período sin duplicar.</p>
      <input type="file" accept=".xlsx" multiple className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => e.target.files?.length && leer(e.target.files)} />
      {error && <div className="mt-3"><Aviso tipo="error">{error}</Aviso></div>}
      {archivos.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {archivos.map((a) => (
            <li key={a.archivo}>
              <b>{a.archivo}</b>:{' '}
              {a.tipo === 'diario' && <>libro diario, {numero(a.lineas.length, 0)} líneas del {fecha(a.desde)} al {fecha(a.hasta)}. {Math.abs(a.debe - a.haber) > 1 ? <span className="text-negativo">No cuadra: debe {numero(a.debe)} y haber {numero(a.haber)}.</span> : <>Cuadra en {numero(a.debe)}.</>}</>}
              {a.tipo === 'iva' && <>IVA {a.libro}, {a.filas.length} comprobantes del {fecha(a.desde)} al {fecha(a.hasta)} por {numero(a.total)}.</>}
              {a.tipo === 'mayor' && <span className="text-texto-suave">es el mayor de cuentas; no hace falta, la misma información viene en el libro diario.</span>}
              {a.tipo === 'desconocido' && <span className="text-negativo">no lo reconozco como un archivo del ERP.</span>}
            </li>
          ))}
        </ul>
      )}
      {m.isError && <div className="mt-3"><Aviso tipo="error">{mensajeDeError(m.error)}</Aviso></div>}
      {hechos.length > 0 && <div className="mt-3"><Aviso tipo="ok">{hechos.map((h) => <span key={h} className="block">{h}</span>)}</Aviso></div>}
      {validos.length > 0 && <div className="mt-3 flex justify-end"><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar {validos.length === 1 ? 'el archivo' : `${validos.length} archivos`}</Boton></div>}
    </section>
  );
}

function Historial() {
  const q = useQuery({ queryKey: ['erp-importaciones'], queryFn: () => api<Importacion[]>('/erp/importaciones') });
  if (!q.data?.length) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-2 font-semibold">Últimas importaciones</h2>
      <div className="overflow-x-auto rounded border border-linea bg-white">
        <table className="w-full text-sm">
          <thead className="bg-superficie/60 text-left text-xs text-texto-suave"><tr><th className="px-3 py-2">Cuándo</th><th className="px-3 py-2">Qué</th><th className="px-3 py-2">Período</th><th className="px-3 py-2 text-right">Filas</th><th className="px-3 py-2">Archivo</th></tr></thead>
          <tbody className="divide-y divide-linea">
            {q.data.slice(0, 8).map((i) => (
              <tr key={i.id}><td className="px-3 py-1.5">{fechaHora(i.creadoEl)}</td><td className="px-3 py-1.5">{NOMBRE_TIPO[i.tipo] ?? i.tipo}</td><td className="px-3 py-1.5">{fecha(i.desde)} al {fecha(i.hasta)}</td><td className="px-3 py-1.5 text-right tabular-nums">{numero(i.filas, 0)}</td><td className="px-3 py-1.5 text-texto-suave">{i.archivo}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Agrupacion({ editable }: { editable: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp-cuentas'], queryFn: () => api<CuentaErp[]>('/erp/cuentas') });
  const m = useMutation({
    mutationFn: ({ id, ...b }: { id: string; categoria: string | null; subcategoria?: string | null }) => api(`/erp/cuentas/${id}`, { metodo: 'PATCH', cuerpo: b }),
    onSuccess: () => qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === 'erp-cuentas' || x.queryKey[0] === 'gestion-eerr' }),
  });
  const resultado = (q.data ?? []).filter((c) => c.tipo === 'ingreso' || c.tipo === 'egreso');
  if (!resultado.length) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-1 font-semibold">Cómo se agrupan las cuentas en el EERR</h2>
      <p className="mb-2 text-sm text-texto-suave">Cada cuenta de resultado del ERP va a una categoría y a un renglón. Viene sugerido; cambialo si preferís otra agrupación. Los cambios se ven enseguida en el EERR contable.</p>
      {m.isError && <div className="mb-2"><Aviso tipo="error">{mensajeDeError(m.error)}</Aviso></div>}
      <div className="overflow-x-auto rounded border border-linea bg-white">
        <table className="w-full text-sm">
          <thead className="bg-superficie/60 text-left text-xs text-texto-suave"><tr><th className="px-3 py-2">Cuenta</th><th className="px-3 py-2">Categoría</th><th className="px-3 py-2">Renglón en el EERR</th></tr></thead>
          <tbody className="divide-y divide-linea">
            {resultado.map((c) => (
              <tr key={c.id}>
                <td className="px-3 py-1"><span className="mr-2 tabular-nums text-texto-suave">{c.codigo}</span>{c.descripcion}</td>
                <td className="px-3 py-1">
                  {editable ? (
                    <Selector aria-label={`Categoría de ${c.descripcion}`} value={c.categoria ?? ''} onChange={(e) => m.mutate({ id: c.id, categoria: e.target.value || null, subcategoria: e.target.value ? c.subcategoria ?? c.descripcion : null })}>
                      <option value="">No va al EERR</option>
                      {CATEGORIAS_ERP.map((x) => <option key={x}>{x}</option>)}
                    </Selector>
                  ) : c.categoria ?? <Insignia>No va al EERR</Insignia>}
                </td>
                <td className="px-3 py-1">
                  {editable && c.categoria ? (
                    <Entrada aria-label={`Renglón de ${c.descripcion}`} defaultValue={c.subcategoria ?? c.descripcion} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.subcategoria && m.mutate({ id: c.id, categoria: c.categoria, subcategoria: e.target.value.trim() })} />
                  ) : c.subcategoria}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function LibrosIva() {
  const [libro, setLibro] = useState<'ventas' | 'compras'>('ventas');
  const [anio, setAnio] = useState(anioActual);
  const q = useQuery({ queryKey: ['erp-iva', libro, anio], queryFn: () => api<Iva>(`/erp/iva?libro=${libro}&anio=${anio}`) });
  const meses = (q.data?.meses ?? []).filter((m) => m.comprobantes);
  const tot = meses.reduce((a, m) => ({ gravado: a.gravado + m.gravado, noGravado: a.noGravado + m.noGravado, iva: a.iva + m.iva, total: a.total + m.total, comprobantes: a.comprobantes + m.comprobantes }), { gravado: 0, noGravado: 0, iva: 0, total: 0, comprobantes: 0 });
  return (
    <section className="mb-8">
      <h2 className="mb-2 font-semibold">Libros IVA del ERP</h2>
      <div className="mb-3 flex gap-3">
        <div className="w-40"><Campo etiqueta="Libro"><Selector value={libro} onChange={(e) => setLibro(e.target.value as 'ventas' | 'compras')}><option value="ventas">IVA ventas</option><option value="compras">IVA compras</option></Selector></Campo></div>
        <div className="w-28"><Campo etiqueta="Año"><Selector value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{[anioActual + 1, anioActual, anioActual - 1].map((a) => <option key={a}>{a}</option>)}</Selector></Campo></div>
      </div>
      {!meses.length ? (
        <p className="text-sm text-texto-suave">{q.isLoading ? 'Cargando…' : `No hay IVA ${libro} del ERP en ${anio}.`}</p>
      ) : (
        <div className="overflow-x-auto rounded border border-linea bg-white">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-superficie/60 text-right text-xs text-texto-suave"><tr><th className="px-3 py-2 text-left">Mes</th><th className="px-3 py-2">Comprobantes</th><th className="px-3 py-2">Gravado</th><th className="px-3 py-2">No gravado</th><th className="px-3 py-2">IVA</th><th className="px-3 py-2">Total</th></tr></thead>
            <tbody className="divide-y divide-linea text-right">
              {meses.map((m) => <tr key={m.mes}><td className="px-3 py-1.5 text-left">{MESES[m.mes - 1]}</td><td className="px-3 py-1.5">{m.comprobantes}</td><td className="px-3 py-1.5">{numero(m.gravado)}</td><td className="px-3 py-1.5">{numero(m.noGravado)}</td><td className="px-3 py-1.5">{numero(m.iva)}</td><td className="px-3 py-1.5">{numero(m.total)}</td></tr>)}
              <tr className="font-semibold"><td className="px-3 py-1.5 text-left">Total</td><td className="px-3 py-1.5">{tot.comprobantes}</td><td className="px-3 py-1.5">{numero(tot.gravado)}</td><td className="px-3 py-1.5">{numero(tot.noGravado)}</td><td className="px-3 py-1.5">{numero(tot.iva)}</td><td className="px-3 py-1.5">{numero(tot.total)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface ResultadoCopia { asientos: number; desde: string; hasta: string; debe: string; haber: string; ventas: number; cobros: number; compras: number; pagos: number; clientesCreados: string[]; proveedoresCreados: number; proveedoresCompletados: number }

/**
 * Copia de APPLYSYS a la contabilidad de la app (la que se repite hasta el pase del 31/12): usa el libro diario ya
 * importado arriba, más lo que APPLYSYS muestra a pagar hoy y, si se sube, la cartera de proveedores.
 */
function CopiarApplysys() {
  const qc = useQueryClient();
  const imp = useQuery({ queryKey: ['erp-importaciones'], queryFn: () => api<Importacion[]>('/erp/importaciones') });
  const diario = (imp.data ?? []).filter((x) => x.tipo === 'diario').sort((a, b) => b.hasta.localeCompare(a.hasta))[0];
  const [aPagar, setAPagar] = useState<ReturnType<typeof leerComprobantesAPagar> | null>(null);
  const [cartera, setCartera] = useState<ReturnType<typeof leerCarteraProveedores> | null>(null);
  // Un error por archivo: leer uno no borra el aviso del otro
  const [error, setError] = useState<{ aPagar?: string; cartera?: string }>({});
  const [entendido, setEntendido] = useState(false);
  const leer = async (f: File | undefined, cual: 'aPagar' | 'cartera') => {
    if (cual === 'aPagar') setAPagar(null);
    else setCartera(null);
    setError((e) => ({ ...e, [cual]: undefined }));
    m.reset();
    if (!f) return;
    try {
      const { default: leerExcel } = await import('read-excel-file');
      const filas = (await leerExcel(f)) as unknown[][];
      if (cual === 'aPagar') setAPagar(leerComprobantesAPagar(filas));
      else setCartera(leerCarteraProveedores(filas));
    } catch (e) {
      const propio = e instanceof Error && /^No parece/.test(e.message);
      setError((x) => ({ ...x, [cual]: propio ? (e as Error).message : 'No se pudo leer el archivo. Tiene que ser el Excel (.xlsx) exportado de APPLYSYS, sin cambios.' }));
    }
  };
  const m = useMutation({
    mutationFn: () => api<ResultadoCopia>('/contabilidad/copiar-applysys', { cuerpo: { aPagarHoy: aPagar!.porProveedor, ...(cartera ? { proveedoresCartera: cartera } : {}) } }),
    onSuccess: () => {
      setEntendido(false);
      qc.invalidateQueries({ predicate: (x) => ['conta', 'ventas', 'compras', 'caja', 'erp', 'gestion'].some((p) => String(x.queryKey[0]).startsWith(p)) });
    },
  });
  const archivo = 'block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white';
  return (
    <section className="mb-8 rounded-lg border border-linea bg-white p-4" aria-labelledby="copiar-applysys">
      <h2 id="copiar-applysys" className="mb-1 font-semibold">Copiar APPLYSYS a la contabilidad</h2>
      <p className="mb-4 text-sm text-texto-suave">Arma el libro diario de la app y los comprobantes históricos (facturas, recibos, compras y órdenes de pago) igual que en APPLYSYS. Reemplaza la copia anterior. Se repite hasta el pase; el 31/12, con todo cerrado en APPLYSYS, es la última.</p>
      <ol className="space-y-4 text-sm">
        <li>
          <p className="font-medium">1. Libro diario de 2026</p>
          <p className="text-texto-suave">{diario ? <>Importado hasta el {fecha(diario.hasta)} ({diario.archivo ?? 'sin nombre'}). Si hay días nuevos, subilos arriba en “Subir archivos”.</> : <span className="text-negativo">Todavía no se importó: subilo arriba en “Subir archivos”.</span>}</p>
        </li>
        <li>
          <label className="font-medium" htmlFor="a-pagar">2. Comprobantes a Pagar (obligatorio)</label>
          <p className="mb-2 text-texto-suave">En APPLYSYS: Proveedores › Comprobantes a Pagar, Desde dos años atrás hasta hoy, botón de Excel. Sirve para que la cuenta corriente de cada proveedor termine igual que allá.</p>
          <input id="a-pagar" type="file" accept=".xlsx" className={archivo} onChange={(e) => leer(e.target.files?.[0], 'aPagar')} />
          {error.aPagar && <p role="alert" className="mt-2 text-negativo">{error.aPagar}</p>}
          {aPagar && <p className="mt-2">{numero(aPagar.comprobantes, 0)} comprobantes de {aPagar.porProveedor.length} proveedores por <b className="tabular-nums">$ {numero(aPagar.total)}</b>. Fijate que sea el mismo total que el pie de la grilla en APPLYSYS.</p>}
        </li>
        <li>
          <label className="font-medium" htmlFor="cartera">3. Cartera de proveedores (opcional)</label>
          <p className="mb-2 text-texto-suave">Completa CUIT, razón social, condición de IVA, plazo de pago e inscripción en Ganancias de los proveedores que todavía no tienen CUIT. No cambia si se les retiene: eso se marca en la app.</p>
          <input id="cartera" type="file" accept=".xlsx" className={archivo} onChange={(e) => leer(e.target.files?.[0], 'cartera')} />
          {error.cartera && <p role="alert" className="mt-2 text-negativo">{error.cartera}</p>}
          {cartera && <p className="mt-2">{numero(cartera.length, 0)} proveedores, {numero(cartera.filter((c) => c.cuit).length, 0)} con CUIT.</p>}
        </li>
      </ol>
      {m.isError && <div className="mt-3"><Aviso tipo="error">{mensajeDeError(m.error)}</Aviso></div>}
      {m.data && (
        <div className="mt-3">
          <Aviso tipo={m.data.debe === m.data.haber ? 'ok' : 'error'}>
            <span className="block">Copiados {numero(m.data.asientos, 0)} asientos del {fecha(m.data.desde)} al {fecha(m.data.hasta)}: debe $ {numero(m.data.debe)}, haber $ {numero(m.data.haber)}. Compará el total con el libro diario de APPLYSYS.</span>
            <span className="block">{m.data.ventas} comprobantes de venta, {m.data.cobros} recibos, {m.data.compras} facturas de compra y {m.data.pagos} órdenes de pago.</span>
            {m.data.clientesCreados.length > 0 && <span className="block">Clientes nuevos: {m.data.clientesCreados.join(', ')}. Revisá si alguno ya existía con otro nombre.</span>}
            {(m.data.proveedoresCreados > 0 || m.data.proveedoresCompletados > 0) && <span className="block">{m.data.proveedoresCreados} proveedores nuevos; {m.data.proveedoresCompletados} completados con la cartera.</span>}
          </Aviso>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={entendido} onChange={(e) => setEntendido(e.target.checked)} /> Reemplaza la copia anterior de APPLYSYS</label>
        <Boton onClick={() => m.mutate()} ocupado={m.isPending} disabled={!diario || !aPagar || !entendido}>Copiar a la contabilidad</Boton>
      </div>
    </section>
  );
}
