import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, hoyIso } from '../../lib/formato';
import { type Empleado, TIPOS_LICENCIA } from '../../lib/rrhh';
import { useSesion } from '../../lib/sesion';

interface Licencia { id: string; empleadoId: string; empleado: string; tipo: string; desde: string; hasta: string; anio: number | null; estado: 'solicitada' | 'aprobada' | 'rechazada'; nota: string | null }
interface Saldo { empleadoId: string; empleado: string; fechaIngreso: string; corresponde: number; tomados: number; saldo: number }
const dias = (d: string, h: string) => Math.round((new Date(`${h}T12:00:00Z`).getTime() - new Date(`${d}T12:00:00Z`).getTime()) / 864e5) + 1;
const TONO = { solicitada: 'atencion', aprobada: 'positivo', rechazada: 'neutro' } as const;

export function Licencias() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState(anioActual);
  const [nueva, setNueva] = useState(false);
  const lics = useQuery({ queryKey: ['rrhh-licencias', sociedad?.id], queryFn: () => api<Licencia[]>('/rrhh/licencias') });
  const saldos = useQuery({ queryKey: ['rrhh-vacaciones', sociedad?.id, anio], queryFn: () => api<Saldo[]>(`/rrhh/vacaciones?anio=${anio}`) });
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('rrhh') });
  const decidir = useMutation({ mutationFn: (x: { id: string; d: 'aprobar' | 'rechazar' }) => api(`/rrhh/licencias/${x.id}/${x.d}`, { cuerpo: {} }), onSuccess: refrescar });
  const pendientes = (lics.data ?? []).filter((l) => l.estado === 'solicitada');
  return (
    <>
      <Encabezado titulo="Licencias y vacaciones" descripcion="Pedidos de licencia, su aprobación y los días de vacaciones de cada persona según su antigüedad." acciones={puede('rrhh:editar') && <Boton onClick={() => setNueva(true)}>Cargar licencia</Boton>} />
      {decidir.isError && <div className="mb-4"><Aviso tipo="error">{mensajeDeError(decidir.error)}</Aviso></div>}
      {pendientes.length > 0 && <div className="mb-4"><Aviso tipo="atencion">Hay <b>{pendientes.length}</b> licencias esperando aprobación.</Aviso></div>}
      <div className="grid gap-8 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <h2 className="mb-3">Licencias</h2>
          <Tabla
            filas={lics.data ?? []}
            clave={(l) => l.id}
            vacio="No hay licencias cargadas."
            columnas={[
              { titulo: 'Persona', celda: (l) => l.empleado },
              { titulo: 'Tipo', celda: (l) => <>{TIPOS_LICENCIA[l.tipo] ?? l.tipo}{l.tipo === 'vacaciones' && l.anio && <span className="block text-xs text-texto-suave">de {l.anio}</span>}</> },
              { titulo: 'Fechas', celda: (l) => <>{fecha(l.desde)} al {fecha(l.hasta)}<span className="block text-xs text-texto-suave">{dias(l.desde, l.hasta)} días corridos</span></> },
              { titulo: 'Estado', celda: (l) => <Insignia tono={TONO[l.estado]}>{l.estado === 'solicitada' ? 'Solicitada' : l.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'}</Insignia> },
              { titulo: '', celda: (l) => l.estado === 'solicitada' && puede('rrhh:aprobar') && <span className="flex gap-3 text-xs"><button type="button" className="font-medium text-tinta hover:underline" onClick={() => decidir.mutate({ id: l.id, d: 'aprobar' })}>Aprobar</button><button type="button" className="text-negativo hover:underline" onClick={() => decidir.mutate({ id: l.id, d: 'rechazar' })}>Rechazar</button></span> },
            ]}
          />
        </section>
        <section className="lg:col-span-2">
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2>Vacaciones</h2>
            <div className="w-28"><Campo etiqueta="Año"><Selector value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{[anioActual + 1, anioActual, anioActual - 1, anioActual - 2].map((a) => <option key={a}>{a}</option>)}</Selector></Campo></div>
          </div>
          <Tabla
            filas={saldos.data ?? []}
            clave={(s) => s.empleadoId}
            vacio="Sin personal en relación de dependencia."
            columnas={[
              { titulo: 'Persona', celda: (s) => <>{s.empleado}<span className="block text-xs text-texto-suave">desde {fecha(s.fechaIngreso)}</span></> },
              { titulo: 'Corresponden', numerica: true, celda: (s) => s.corresponde },
              { titulo: 'Tomados', numerica: true, celda: (s) => s.tomados },
              { titulo: 'Saldo', numerica: true, celda: (s) => <span className={s.saldo < 0 ? 'text-negativo' : 'font-medium'}>{s.saldo}</span> },
            ]}
          />
          <p className="mt-2 text-xs text-texto-suave">Días corridos según la Ley de Contrato de Trabajo (art. 150): hasta 5 años de antigüedad 14, hasta 10 años 21, hasta 20 años 28 y más de 20 años 35.</p>
        </section>
      </div>
      <Dialogo abierto={nueva} titulo="Cargar licencia" alCerrar={() => setNueva(false)}>
        <FormLicencia alListo={() => { refrescar(); setNueva(false); }} />
      </Dialogo>
    </>
  );
}

function FormLicencia({ alListo }: { alListo: () => void }) {
  const { sociedad } = useSesion();
  const es = useQuery({ queryKey: ['rrhh-empleados', sociedad?.id], queryFn: () => api<Empleado[]>('/rrhh/empleados') });
  const [d, setD] = useState({ empleadoId: '', tipo: 'vacaciones', desde: hoyIso(), hasta: hoyIso(), anio: String(new Date().getFullYear()), nota: '' });
  const m = useMutation({ mutationFn: () => api('/rrhh/licencias', { cuerpo: { ...d, anio: d.tipo === 'vacaciones' ? Number(d.anio) : null, nota: d.nota || null } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Persona"><Selector value={d.empleadoId} onChange={(e) => setD({ ...d, empleadoId: e.target.value })} required><option value="">Elegí</option>{es.data?.filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</Selector></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Tipo"><Selector value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}>{Object.entries(TIPOS_LICENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selector></Campo>
        {d.tipo === 'vacaciones' && <Campo etiqueta="Vacaciones del año"><Entrada type="number" value={d.anio} onChange={(e) => setD({ ...d, anio: e.target.value })} /></Campo>}
        <Campo etiqueta="Desde"><Entrada type="date" value={d.desde} onChange={(e) => setD({ ...d, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={d.hasta} onChange={(e) => setD({ ...d, hasta: e.target.value })} /></Campo>
      </div>
      {d.hasta >= d.desde && <p className="text-sm text-texto-suave">{dias(d.desde, d.hasta)} días corridos</p>}
      <Campo etiqueta="Nota"><Entrada value={d.nota} onChange={(e) => setD({ ...d, nota: e.target.value })} placeholder="Ej. certificado médico presentado" /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}
