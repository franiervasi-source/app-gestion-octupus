import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Encabezado, Entrada, Insignia, Selector, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { CATEGORIAS_ERP, leerArchivoErp, type ArchivoErp } from '../../lib/erp';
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
