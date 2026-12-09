import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Insignia, mensajeDeError, Selector } from '../../componentes/ui';
import { api, ErrorApi } from '../../lib/api';
import { fecha, fechaHora, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

interface Cambio {
  id: number;
  tabla: string;
  tablaNombre: string;
  registroId: string;
  accion: 'INSERT' | 'UPDATE' | 'DELETE';
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  usuario: string;
  ip: string | null;
  revierteA: number | null;
  fecha: string;
}

const TABLAS: [string, string][] = [
  ['', 'Todo'],
  ['usuarios', 'Usuarios'],
  ['asignaciones_rol', 'Roles de usuarios'],
  ['roles', 'Roles'],
  ['roles_permisos', 'Permisos de roles'],
  ['sociedades', 'Sociedades'],
  ['participaciones', 'Participaciones'],
  ['cotizaciones', 'Tipo de cambio'],
];
const ACCION = { INSERT: 'Alta', UPDATE: 'Cambio', DELETE: 'Baja' } as const;
const OCULTAS = ['id', 'creado_el', 'creado_por', 'modificado_el', 'modificado_por'];

/** Columnas que cambiaron, con su valor anterior y el nuevo. */
export function diferencias(c: Pick<Cambio, 'antes' | 'despues'>): { campo: string; antes: unknown; despues: unknown }[] {
  const claves = [...new Set([...Object.keys(c.antes ?? {}), ...Object.keys(c.despues ?? {})])].filter((k) => !OCULTAS.includes(k));
  return claves.filter((k) => JSON.stringify(c.antes?.[k]) !== JSON.stringify(c.despues?.[k])).map((k) => ({ campo: k.replace(/_/g, ' '), antes: c.antes?.[k], despues: c.despues?.[k] }));
}
const mostrar = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'sí' : 'no') : String(v));

export function Auditoria() {
  const { puede } = useSesion();
  const [tabla, setTabla] = useState('');
  const [sistema, setSistema] = useState(false);
  const [confirmar, setConfirmar] = useState<Cambio | null>(null);
  const cambios = useInfiniteQuery({
    queryKey: ['auditoria', tabla, sistema],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Cambio[]>(`/auditoria?limite=50&incluirSistema=${sistema ? 'si' : 'no'}${tabla ? `&tabla=${tabla}` : ''}${pageParam ? `&antesDe=${pageParam}` : ''}`),
    getNextPageParam: (ultima) => (ultima.length === 50 ? ultima[ultima.length - 1].id : undefined),
  });
  const filas = cambios.data?.pages.flat() ?? [];

  return (
    <>
      <Encabezado titulo="Auditoría" descripcion="Quién creó, cambió o dio de baja cada dato, y cuándo. Un cambio equivocado se puede revertir: la reversión también queda registrada." />
      <div className="mb-4 flex flex-wrap items-end gap-6">
        <div className="w-64">
          <Campo etiqueta="Qué mirar">
            <Selector value={tabla} onChange={(e) => setTabla(e.target.value)}>
              {TABLAS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </Selector>
          </Campo>
        </div>
        <label className="inline-flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-tinta" checked={sistema} onChange={(e) => setSistema(e.target.checked)} />
          Incluir la carga inicial y los procesos automáticos
        </label>
      </div>
      {cambios.isError && <Aviso tipo="error">{mensajeDeError(cambios.error)}</Aviso>}
      <ol className="divide-y divide-linea rounded border border-linea bg-white">
        {filas.map((c) => (
          <li key={c.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[180px_1fr_auto]">
            <div className="text-sm">
              <p className="font-medium">{c.usuario}</p>
              <p className="text-texto-suave">{fechaHora(c.fecha)}</p>
            </div>
            <div className="min-w-0 text-sm">
              <p>
                <Insignia tono={c.accion === 'INSERT' ? 'positivo' : c.accion === 'DELETE' ? 'negativo' : 'tinta'}>{ACCION[c.accion]}</Insignia> <span className="font-medium">{c.tablaNombre}</span>
                {c.revierteA && <span className="text-texto-suave"> · revierte el cambio #{c.revierteA}</span>}
              </p>
              {c.accion === 'UPDATE' ? (
                <ul className="mt-1 space-y-0.5 text-texto-suave">
                  {diferencias(c).map((d) => (
                    <li key={d.campo} className="break-words">
                      {d.campo}: <span className="line-through">{mostrar(d.antes)}</span> <span className="text-texto">{mostrar(d.despues)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 truncate text-texto-suave">{resumen(c.despues ?? c.antes)}</p>
              )}
            </div>
            <div className="flex items-start">{puede('plataforma:auditoria_revertir') && !c.revierteA && <Boton variante="texto" onClick={() => setConfirmar(c)}>Revertir</Boton>}</div>
          </li>
        ))}
        {cambios.isSuccess && filas.length === 0 && <li className="px-4 py-10 text-center text-texto-suave">No hay cambios registrados.</li>}
      </ol>
      {cambios.hasNextPage && (
        <div className="mt-4 text-center">
          <Boton variante="secundario" ocupado={cambios.isFetchingNextPage} onClick={() => cambios.fetchNextPage()}>Ver cambios anteriores</Boton>
        </div>
      )}
      {confirmar && <ConfirmarReversion cambio={confirmar} alCerrar={() => setConfirmar(null)} />}
    </>
  );
}

function resumen(d: Record<string, unknown> | null): string {
  if (!d) return '';
  const valor = (k: string) => (k === 'fecha' ? fecha(String(d[k])) : k === 'valor' ? numero(d[k] as string) : mostrar(d[k]));
  return ['nombre', 'razon_social', 'email', 'permiso', 'tipo', 'fecha', 'valor'].filter((k) => d[k] !== undefined).map((k) => `${k.replace(/_/g, ' ')}: ${valor(k)}`).join(', ');
}

function ConfirmarReversion({ cambio, alCerrar }: { cambio: Cambio; alCerrar: () => void }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (forzar: boolean) => api(`/auditoria/${cambio.id}/revertir`, { cuerpo: { forzar } }),
    onSuccess: () => {
      qc.invalidateQueries();
      alCerrar();
    },
  });
  const conflicto = m.error instanceof ErrorApi && m.error.estado === 409;
  const efecto = cambio.accion === 'INSERT' ? 'El registro se da de baja (o se desactiva si se puede).' : cambio.accion === 'DELETE' ? 'El registro vuelve a existir como estaba.' : 'Los campos vuelven al valor anterior.';
  return (
    <Dialogo abierto titulo={`Revertir el cambio #${cambio.id}`} alCerrar={alCerrar}>
      <div className="space-y-4 text-sm">
        <p>
          {ACCION[cambio.accion]} en {cambio.tablaNombre}, hecho por {cambio.usuario} el {fechaHora(cambio.fecha)}. {efecto}
        </p>
        {m.isError && <Aviso tipo={conflicto ? 'atencion' : 'error'}>{mensajeDeError(m.error)}</Aviso>}
        <div className="flex justify-end gap-2">
          <Boton variante="secundario" onClick={alCerrar}>Cancelar</Boton>
          {conflicto ? (
            <Boton variante="peligro" ocupado={m.isPending} onClick={() => m.mutate(true)}>Revertir igual</Boton>
          ) : (
            <Boton ocupado={m.isPending} onClick={() => m.mutate(false)}>Revertir</Boton>
          )}
        </div>
      </div>
    </Dialogo>
  );
}
