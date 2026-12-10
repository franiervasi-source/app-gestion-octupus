import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Aviso, Boton, Campo, Encabezado, Entrada, Insignia, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { fecha, numero } from '../../lib/formato';
import { MODALIDAD, TIPOS_LICENCIA } from '../../lib/rrhh';
import { useSesion } from '../../lib/sesion';

interface Novedad { diasTrabajados: number | null; horasExtra50: string; horasExtra100: string; ausencias: number; adelantos: string; bonos: string; comisiones: string; observaciones: string | null }
interface Fila { empleadoId: string; empleado: string; cuil: string | null; modalidad: keyof typeof MODALIDAD; alta: string | null; baja: string | null; licencias: { tipo: string; desde: string; hasta: string; dias: number }[]; sueldoBasico?: string | null; cambioSueldo?: { desde: string; bruto: string } | null; novedad: Novedad | null }
interface Periodo { periodo: string; diasDelPeriodo: number; cerrado: boolean; verSueldos: boolean; filas: Fila[] }
const CAMPOS: { k: keyof Novedad; t: string; ancho: string }[] = [
  { k: 'diasTrabajados', t: 'Días trab.', ancho: 'w-16' },
  { k: 'ausencias', t: 'Ausencias', ancho: 'w-16' },
  { k: 'horasExtra50', t: 'HE 50 %', ancho: 'w-16' },
  { k: 'horasExtra100', t: 'HE 100 %', ancho: 'w-16' },
  { k: 'bonos', t: 'Bonos', ancho: 'w-28' },
  { k: 'comisiones', t: 'Comisiones', ancho: 'w-28' },
  { k: 'adelantos', t: 'Adelantos', ancho: 'w-28' },
];
const mesAnterior = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };

/** Lo que el estudio contable necesita cada mes para liquidar sueldos. */
export function Novedades() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState(mesAnterior);
  const q = useQuery({ queryKey: ['rrhh-novedades', sociedad?.id, periodo], queryFn: () => api<Periodo>(`/rrhh/novedades/${periodo}`) });
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  useEffect(() => setEdits({}), [periodo, sociedad?.id]);
  const p = q.data;
  const editable = puede('rrhh:editar') && !p?.cerrado;
  const valor = (f: Fila, k: keyof Novedad) => edits[f.empleadoId]?.[k] ?? (f.novedad?.[k] === null || f.novedad?.[k] === undefined ? (k === 'diasTrabajados' ? '' : '') : String(Number(f.novedad[k]) || (k === 'observaciones' ? f.novedad[k] : '') || ''));
  const cambiar = (id: string, k: string, v: string) => setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const refrescar = () => qc.invalidateQueries({ queryKey: ['rrhh-novedades'] });
  const guardar = useMutation({
    mutationFn: async () => {
      for (const [id, c] of Object.entries(edits)) {
        const f = p!.filas.find((x) => x.empleadoId === id)!;
        const n = (k: keyof Novedad) => Number((c[k] ?? valor(f, k) ?? '0').toString().replace(',', '.')) || 0;
        await api(`/rrhh/novedades/${periodo}/${id}`, { metodo: 'PUT', cuerpo: { diasTrabajados: (c.diasTrabajados ?? valor(f, 'diasTrabajados')) === '' ? null : n('diasTrabajados'), ausencias: n('ausencias'), horasExtra50: n('horasExtra50'), horasExtra100: n('horasExtra100'), bonos: n('bonos'), comisiones: n('comisiones'), adelantos: n('adelantos'), observaciones: c.observaciones ?? f.novedad?.observaciones ?? null } });
      }
    },
    onSuccess: () => { setEdits({}); refrescar(); },
  });
  const cierre = useMutation({ mutationFn: (a: 'cerrar' | 'reabrir') => api(`/rrhh/novedades/${periodo}/${a}`, { cuerpo: {} }), onSuccess: refrescar });
  const lic = (f: Fila) => f.licencias.map((l) => `${TIPOS_LICENCIA[l.tipo] ?? l.tipo} ${l.dias} d (${fecha(l.desde)} al ${fecha(l.hasta)})`).join('; ');
  const exportar = () =>
    p &&
    descargarCsv(`novedades-sueldos-${sociedad?.codigo}-${periodo}.csv`, [
      ['Período', 'Apellido y nombre', 'CUIL', 'Modalidad', ...(p.verSueldos ? ['Sueldo básico vigente', 'Cambio de sueldo'] : []), 'Alta', 'Baja', 'Días trabajados', 'Ausencias', 'Horas extra 50%', 'Horas extra 100%', 'Bonos', 'Comisiones', 'Adelantos', 'Licencias del mes', 'Observaciones'],
      ...p.filas.map((f) => [
        periodo, f.empleado, f.cuil ?? '', MODALIDAD[f.modalidad],
        ...(p.verSueldos ? [f.sueldoBasico ? csvNumero(f.sueldoBasico) : '', f.cambioSueldo ? `desde ${f.cambioSueldo.desde}: ${csvNumero(f.cambioSueldo.bruto)}` : ''] : []),
        f.alta ?? '', f.baja ?? '', f.novedad?.diasTrabajados ?? p.diasDelPeriodo, f.novedad?.ausencias ?? 0, csvNumero(f.novedad?.horasExtra50 ?? 0), csvNumero(f.novedad?.horasExtra100 ?? 0), csvNumero(f.novedad?.bonos ?? 0), csvNumero(f.novedad?.comisiones ?? 0), csvNumero(f.novedad?.adelantos ?? 0), lic(f), f.novedad?.observaciones ?? '',
      ]),
    ]);
  const hayCambios = Object.keys(edits).length > 0;
  return (
    <>
      <Encabezado
        titulo="Novedades de sueldos"
        descripcion="Todo lo del mes que el estudio contable necesita para liquidar: altas y bajas, licencias, horas extra, bonos, adelantos y cambios de sueldo."
        acciones={<>
          <Boton variante="secundario" onClick={exportar} disabled={!p?.filas.length || hayCambios}>Descargar para el estudio contable</Boton>
          {puede('rrhh:aprobar') && p && (p.cerrado ? <Boton variante="secundario" ocupado={cierre.isPending} onClick={() => cierre.mutate('reabrir')}>Reabrir mes</Boton> : <Boton ocupado={cierre.isPending} disabled={hayCambios} onClick={() => cierre.mutate('cerrar')}>Cerrar mes</Boton>)}
        </>}
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Mes"><Entrada type="month" value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} /></Campo>
        {p?.cerrado && <Insignia tono="positivo">Cerrado: ya no se puede modificar</Insignia>}
        {hayCambios && <Boton ocupado={guardar.isPending} onClick={() => guardar.mutate()}>Guardar cambios</Boton>}
      </div>
      {(guardar.isError || cierre.isError) && <div className="mb-4"><Aviso tipo="error">{mensajeDeError(guardar.error ?? cierre.error)}</Aviso></div>}
      {!p?.filas.length ? (
        <div className="rounded border border-dashed border-linea px-6 py-10 text-center text-texto-suave">{q.isLoading ? 'Cargando…' : 'No hay personal activo en este mes.'}</div>
      ) : (
        <div className="overflow-x-auto rounded border border-linea bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-linea bg-superficie/60 text-left text-texto-suave">
                <th className="sticky left-0 min-w-[14rem] bg-superficie px-3 py-2 font-medium">Persona</th>
                {p.verSueldos && <th className="px-2 py-2 text-right font-medium">Básico</th>}
                {CAMPOS.map((c) => <th key={c.k} className="px-2 py-2 text-right font-medium">{c.t}</th>)}
                <th className="min-w-[14rem] px-2 py-2 font-medium">Licencias y observaciones</th>
              </tr>
            </thead>
            <tbody>
              {p.filas.map((f) => (
                <tr key={f.empleadoId} className="border-b border-linea align-top last:border-0">
                  <th scope="row" className="sticky left-0 bg-white px-3 py-1.5 text-left font-normal">
                    <span className="font-medium">{f.empleado}</span>
                    <span className="block text-xs text-texto-suave">{f.cuil ?? 'Sin CUIL'}{f.modalidad !== 'dependencia' && ` · ${MODALIDAD[f.modalidad]}`}</span>
                    {f.alta && <Insignia tono="tinta">Alta {fecha(f.alta)}</Insignia>} {f.baja && <Insignia tono="negativo">Baja {fecha(f.baja)}</Insignia>}
                  </th>
                  {p.verSueldos && <td className="px-2 py-1.5 text-right tabular-nums">{f.sueldoBasico ? numero(f.sueldoBasico, 0) : '—'}{f.cambioSueldo && <span className="block text-xs text-atencion">nuevo desde {fecha(f.cambioSueldo.desde)}</span>}</td>}
                  {CAMPOS.map((c) => (
                    <td key={c.k} className="px-1 py-1 text-right">
                      <Entrada className={`${c.ancho} text-right`} inputMode="decimal" disabled={!editable} value={valor(f, c.k)} placeholder={c.k === 'diasTrabajados' ? String(p.diasDelPeriodo) : '0'} onChange={(e) => cambiar(f.empleadoId, c.k, e.target.value)} aria-label={`${c.t} de ${f.empleado}`} />
                    </td>
                  ))}
                  <td className="px-2 py-1">
                    {f.licencias.length > 0 && <span className="mb-1 block text-xs text-texto-suave">{lic(f)}</span>}
                    <Entrada disabled={!editable} value={edits[f.empleadoId]?.observaciones ?? f.novedad?.observaciones ?? ''} onChange={(e) => cambiar(f.empleadoId, 'observaciones', e.target.value)} placeholder="Observaciones" aria-label={`Observaciones de ${f.empleado}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-texto-suave">Las licencias aprobadas del mes aparecen solas. Los días trabajados vacíos se toman como el mes completo ({p?.diasDelPeriodo ?? 30} días).</p>
    </>
  );
}
