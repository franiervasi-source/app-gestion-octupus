import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { Perfil } from '../../lib/comercial';
import { fecha, hoyIso, numero, porcentaje } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';

/** Matriz salarial por perfil (hoja HH Eng): costo mensual y costo hora, con vigencias. */
export function Matriz() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const [historial, setHistorial] = useState(false);
  const [tc, setTc] = useState('');
  const [editar, setEditar] = useState<Perfil | 'nuevo' | null>(null);
  const q = useQuery({ queryKey: ['comercial-perfiles', historial], queryFn: () => api<Perfil[]>(`/comercial/perfiles${historial ? '?todos=si' : ''}`) });
  const activo = useMutation({ mutationFn: (p: Perfil) => api(`/comercial/perfiles/${p.id}`, { metodo: 'PATCH', cuerpo: { activo: !p.activo } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['comercial-perfiles'] }) });
  const tcN = Number(tc.replace(',', '.')) || 0;
  return (
    <>
      <Encabezado
        titulo="Matriz de costos"
        descripcion="Costo de cada perfil: salario × (1 + cargas de la compañía) + adicional de RR.HH., dividido por las horas del mes. El cotizador usa la vigencia más reciente."
        acciones={<>
          <label className="flex items-center gap-2 text-sm text-texto-suave"><input type="checkbox" checked={historial} onChange={(e) => setHistorial(e.target.checked)} /> Ver vigencias anteriores</label>
          {puede('comercial:aprobar') && <Boton onClick={() => setEditar('nuevo')}>Nueva vigencia</Boton>}
        </>}
      />
      <div className="mb-4 w-64">
        <Campo etiqueta="Tipo de cambio (pesos por dólar)" ayuda="Para ver el costo hora en dólares"><Entrada inputMode="decimal" value={tc} onChange={(e) => setTc(e.target.value)} placeholder="Ej. 1520" className="w-40" /></Campo>
      </div>
      {q.isError && <Aviso tipo="error">{mensajeDeError(q.error)}</Aviso>}
      <Tabla
        filas={q.data ?? []}
        clave={(p) => p.id}
        vacio="No hay perfiles cargados."
        alClicFila={puede('comercial:aprobar') ? (p) => setEditar(p) : undefined}
        columnas={[
          { titulo: 'Perfil', celda: (p) => <>{p.nombre} {!p.activo && <Insignia>inactivo</Insignia>}</> },
          { titulo: 'Vigente desde', celda: (p) => fecha(p.vigenteDesde) },
          { titulo: 'Salario', numerica: true, celda: (p) => `${p.moneda} ${numero(p.salario, 0)}` },
          { titulo: 'Cargas', numerica: true, celda: (p) => porcentaje(p.porcentajeCostoCompania, 0) },
          { titulo: 'Adicional', numerica: true, celda: (p) => numero(p.adicionalRRHH, 0) },
          { titulo: 'Horas/mes', numerica: true, celda: (p) => numero(p.horasMes, 1) },
          { titulo: 'Costo mensual', numerica: true, celda: (p) => numero(p.costoMensual, 0) },
          { titulo: 'Costo hora', numerica: true, celda: (p) => <b>{numero(p.costoHora, 2)}</b> },
          { titulo: 'Costo hora USD', numerica: true, celda: (p) => (p.moneda === 'USD' ? numero(p.costoHora, 2) : tcN ? numero(Number(p.costoHora) / tcN, 2) : '—') },
          ...(puede('comercial:aprobar') ? [{ titulo: '', celda: (p: Perfil) => <button type="button" className="text-xs text-tinta hover:underline" onClick={(e) => { e.stopPropagation(); activo.mutate(p); }}>{p.activo ? 'Desactivar' : 'Activar'}</button> }] : []),
        ]}
      />
      <Dialogo abierto={!!editar} titulo={editar === 'nuevo' ? 'Nueva vigencia de un perfil' : editar ? `Nueva vigencia: ${editar.nombre}` : ''} alCerrar={() => setEditar(null)}>
        {editar && <FormPerfil base={editar === 'nuevo' ? null : editar} alListo={() => { qc.invalidateQueries({ queryKey: ['comercial-perfiles'] }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormPerfil({ base, alListo }: { base: Perfil | null; alListo: () => void }) {
  const [d, setD] = useState({ nombre: base?.nombre ?? '', salario: base?.salario ?? '', cargas: base ? String(Number(base.porcentajeCostoCompania) * 100) : '50', adicional: base?.adicionalRRHH ?? '0', horas: base?.horasMes ?? '151.8', moneda: base?.moneda ?? 'ARS', vigenteDesde: hoyIso().slice(0, 8) + '01' });
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const n = (v: string) => Number(String(v).replace(',', '.'));
  const m = useMutation({ mutationFn: () => api('/comercial/perfiles', { cuerpo: { nombre: d.nombre, salario: n(d.salario), porcentajeCostoCompania: n(d.cargas) / 100, adicionalRRHH: n(d.adicional), horasMes: n(d.horas), moneda: d.moneda, vigenteDesde: d.vigenteDesde } }), onSuccess: alListo });
  const costoHora = (n(d.salario) * (1 + n(d.cargas) / 100) + n(d.adicional)) / (n(d.horas) || 1);
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Perfil"><Entrada {...set('nombre')} required readOnly={!!base} /></Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Salario mensual"><Entrada inputMode="decimal" {...set('salario')} required /></Campo>
        <Campo etiqueta="Moneda"><Selector {...set('moneda')}><option>ARS</option><option>USD</option><option>MXN</option></Selector></Campo>
        <Campo etiqueta="Cargas de la compañía (%)"><Entrada inputMode="decimal" {...set('cargas')} required /></Campo>
        <Campo etiqueta="Adicional RR.HH. por mes"><Entrada inputMode="decimal" {...set('adicional')} /></Campo>
        <Campo etiqueta="Horas por mes"><Entrada inputMode="decimal" {...set('horas')} required /></Campo>
        <Campo etiqueta="Vigente desde" ayuda="La misma fecha corrige esa vigencia; otra fecha agrega una nueva"><Entrada type="date" {...set('vigenteDesde')} required /></Campo>
      </div>
      <p className="text-sm">Costo hora: <b className="tabular-nums">{d.moneda} {numero(Number.isFinite(costoHora) ? costoHora : 0, 2)}</b></p>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}
