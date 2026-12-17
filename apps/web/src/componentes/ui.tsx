import { ButtonHTMLAttributes, forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, useEffect, useRef, useState } from 'react';
import { ErrorApi } from '../lib/api';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type VarianteBoton = 'principal' | 'secundario' | 'peligro' | 'texto';
export function Boton({ variante = 'principal', className, ocupado, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: VarianteBoton; ocupado?: boolean }) {
  const estilos: Record<VarianteBoton, string> = {
    principal: 'bg-tinta text-white hover:bg-tinta-600 disabled:bg-tinta/50',
    secundario: 'border border-linea bg-white text-texto hover:bg-superficie disabled:text-texto-suave',
    peligro: 'border border-negativo/30 bg-white text-negativo hover:bg-negativo-fondo',
    texto: 'text-tinta hover:underline px-0',
  };
  return (
    <button {...p} disabled={p.disabled || ocupado} className={cx('inline-flex h-9 items-center justify-center gap-2 rounded px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed', estilos[variante], className)}>
      {ocupado ? 'Procesando…' : children}
    </button>
  );
}

export const Entrada = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Entrada({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cx('h-9 w-full rounded border border-linea bg-white px-3 text-sm placeholder:text-texto-suave/70 focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15', className)} />;
});

export function Selector({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx('h-9 w-full rounded border border-linea bg-white px-2 text-sm focus:border-tinta focus:outline-none focus:ring-2 focus:ring-tinta/15', className)}>
      {children}
    </select>
  );
}

export function Campo({ etiqueta, ayuda, error, children }: { etiqueta: string; ayuda?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{etiqueta}</span>
      {children}
      {error ? <span className="block text-sm text-negativo">{error}</span> : ayuda ? <span className="block text-sm text-texto-suave">{ayuda}</span> : null}
    </label>
  );
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'error' | 'ok' | 'atencion'; children: ReactNode }) {
  const e = { info: 'bg-tinta-50 border-tinta-100 text-texto', error: 'bg-negativo-fondo border-negativo/20 text-negativo', ok: 'bg-positivo-fondo border-positivo/20 text-positivo', atencion: 'bg-atencion-fondo border-atencion/20 text-atencion' }[tipo];
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={cx('rounded border px-4 py-3 text-sm', e)}>
      {children}
    </div>
  );
}

export function mensajeDeError(e: unknown): string | null {
  if (!e) return null;
  if (e instanceof ErrorApi) return e.errores?.length ? e.errores.map((x) => x.mensaje).join('. ') : e.message;
  return 'No se pudo conectar con el servidor. Revisá tu conexión.';
}

export function Encabezado({ titulo, descripcion, acciones }: { titulo: string; descripcion?: string; acciones?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1>{titulo}</h1>
        {descripcion && <p className="mt-1 text-texto-suave">{descripcion}</p>}
      </div>
      {acciones && <div className="flex gap-2">{acciones}</div>}
    </header>
  );
}

export interface Columna<T> {
  titulo: string;
  celda: (fila: T) => ReactNode;
  numerica?: boolean;
  ancho?: string;
}
/** Páginas de una lista larga, como en APPLYSYS: "Página 1 de 4 (316 elementos)" con anterior y siguiente. */
export function Paginador({ pagina, paginas, total, alCambiar }: { pagina: number; paginas: number; total: number; alCambiar: (p: number) => void }) {
  if (paginas <= 1) return null;
  const boton = 'h-9 min-w-9 rounded border border-linea bg-white px-3 text-sm hover:border-tinta disabled:opacity-40 disabled:hover:border-linea';
  return (
    <nav aria-label="Páginas" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-texto-suave">
      <span className="tabular-nums">Página {pagina + 1} de {paginas} ({total.toLocaleString('es-AR')} elementos)</span>
      <span className="flex gap-2">
        <button type="button" className={boton} disabled={pagina === 0} onClick={() => alCambiar(0)} aria-label="Primera página">«</button>
        <button type="button" className={boton} disabled={pagina === 0} onClick={() => alCambiar(pagina - 1)}>Anterior</button>
        <button type="button" className={boton} disabled={pagina >= paginas - 1} onClick={() => alCambiar(pagina + 1)}>Siguiente</button>
        <button type="button" className={boton} disabled={pagina >= paginas - 1} onClick={() => alCambiar(paginas - 1)} aria-label="Última página">»</button>
      </span>
    </nav>
  );
}

/** Página actual de una lista; vuelve a la primera cuando cambia la cantidad (por ejemplo, al filtrar). */
export function usePaginas<T>(filas: T[], porPagina = 100) {
  const [pagina, setPagina] = useState(0);
  const paginas = Math.max(1, Math.ceil(filas.length / porPagina));
  useEffect(() => setPagina(0), [filas.length]);
  const actual = Math.min(pagina, paginas - 1);
  return { visibles: filas.slice(actual * porPagina, (actual + 1) * porPagina), pagina: actual, paginas, total: filas.length, alCambiar: (p: number) => { setPagina(p); window.scrollTo({ top: 0, behavior: 'smooth' }); } };
}

export function Tabla<T>({ filas, columnas, clave, vacio, alClicFila, porPagina = 100 }: { filas: T[]; columnas: Columna<T>[]; clave: (f: T) => string | number; vacio: ReactNode; alClicFila?: (f: T) => void; porPagina?: number }) {
  const { visibles, ...pag } = usePaginas(filas, porPagina);
  if (!filas.length) return <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">{vacio}</div>;
  return (
    <>
      <div className="overflow-x-auto rounded border border-linea bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-linea bg-superficie/60 text-left text-texto-suave">
              {columnas.map((c) => (
                <th key={c.titulo} scope="col" className={cx('px-3 py-2 font-medium', c.numerica && 'text-right')} style={{ width: c.ancho }}>
                  {c.titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={clave(f)} onClick={alClicFila ? () => alClicFila(f) : undefined} className={cx('border-b border-linea last:border-0', alClicFila && 'cursor-pointer hover:bg-tinta-50')}>
                {columnas.map((c) => (
                  <td key={c.titulo} className={cx('px-3 py-2 align-top', c.numerica && 'text-right tabular-nums')}>
                    {c.celda(f)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Paginador {...pag} />
    </>
  );
}

export function Insignia({ tono = 'neutro', children }: { tono?: 'neutro' | 'positivo' | 'negativo' | 'atencion' | 'tinta'; children: ReactNode }) {
  const t = { neutro: 'bg-superficie text-texto-suave', positivo: 'bg-positivo-fondo text-positivo', negativo: 'bg-negativo-fondo text-negativo', atencion: 'bg-atencion-fondo text-atencion', tinta: 'bg-tinta-50 text-tinta' }[tono];
  return <span className={cx('inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium', t)}>{children}</span>;
}

/** Diálogo modal nativo: maneja foco y la tecla Escape. */
export function Dialogo({ abierto, titulo, alCerrar, children, ancho = 'max-w-lg' }: { abierto: boolean; titulo: string; alCerrar: () => void; children: ReactNode; ancho?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal?.();
    if (!abierto && d.open) d.close?.();
  }, [abierto]);
  return (
    <dialog ref={ref} onClose={alCerrar} className={cx('w-full rounded-lg border border-linea p-0 shadow-xl backdrop:bg-texto/30', ancho)}>
      {abierto && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2>{titulo}</h2>
            <button type="button" onClick={alCerrar} aria-label="Cerrar" className="text-xl leading-none text-texto-suave hover:text-texto">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Números de comprobantes en una celda: los dos primeros sin cortarse y "y N más"; el resto, al pasar el mouse. */
export function Numeros({ numeros, vacio }: { numeros: (string | null | undefined)[]; vacio?: ReactNode }) {
  const ns = numeros.filter((n): n is string => !!n);
  if (!ns.length) return <>{vacio ?? null}</>;
  const resto = ns.length - 2;
  return (
    <span title={ns.length > 2 ? ns.join(', ') : undefined} className="text-texto-suave">
      {ns.slice(0, 2).map((n, i) => (
        <span key={n + i} className="block whitespace-nowrap tabular-nums">{n}</span>
      ))}
      {resto > 0 && <span className="block text-xs">y {resto} más</span>}
    </span>
  );
}
