import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError } from '../../componentes/ui';
import { api } from '../../lib/api';
import { useSesion } from '../../lib/sesion';
import type { Cuenta } from './Contabilidad';

const TIPO: Record<string, string> = { activo: 'Activo', pasivo: 'Pasivo', patrimonio: 'Patrimonio neto', ingreso: 'Resultado positivo', egreso: 'Resultado negativo' };

export function PlanDeCuentas() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['conta-cuentas'], queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const [editar, setEditar] = useState<Cuenta | 'nueva' | null>(null);
  const [buscar, setBuscar] = useState('');
  const editable = puede('contabilidad:editar');
  const filas = (q.data ?? []).filter((c) => !buscar || `${c.codigo} ${c.nombre}`.toLowerCase().includes(buscar.toLowerCase()));
  return (
    <>
      <Encabezado titulo="Plan de cuentas" descripcion="Las cuentas en negrita son rubros que agrupan; los asientos van a las cuentas de detalle. Una cuenta con movimientos no se borra: se desactiva." acciones={editable && <Boton onClick={() => setEditar('nueva')}>Nueva cuenta</Boton>} />
      <div className="mb-3 w-72"><Campo etiqueta="Buscar"><Entrada value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Código o nombre" /></Campo></div>
      <div className="overflow-hidden rounded border border-linea bg-white">
        <ul className="divide-y divide-linea text-sm">
          {filas.map((c) => {
            const nivel = c.codigo.split('.').length - 1;
            return (
              <li key={c.id} className="flex items-center gap-3 px-3 py-1.5" style={{ paddingLeft: `${0.75 + nivel * 1.25}rem` }}>
                <span className="w-24 shrink-0 tabular-nums text-texto-suave">{c.codigo}</span>
                <span className={c.imputable ? '' : 'font-semibold'}>{c.nombre}</span>
                {nivel === 0 && <Insignia>{TIPO[c.tipo]}</Insignia>}
                {!c.activo && <Insignia>Inactiva</Insignia>}
                {c.rubroGestion && <span className="hidden text-xs text-texto-suave md:inline">EERR: {c.rubroGestion}</span>}
                <span className="ml-auto flex gap-3 text-xs">
                  {c.imputable && <Link to={`/contabilidad/mayor?cuenta=${c.id}`} className="text-tinta hover:underline">Mayor</Link>}
                  {editable && <button type="button" className="text-tinta hover:underline" onClick={() => setEditar(c)}>Editar</button>}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <Dialogo abierto={!!editar} titulo={editar === 'nueva' ? 'Nueva cuenta' : editar ? `${editar.codigo} ${editar.nombre}` : ''} alCerrar={() => setEditar(null)}>
        {editar && <FormCuenta cuenta={editar === 'nueva' ? null : editar} alListo={() => { qc.invalidateQueries({ queryKey: ['conta-cuentas'] }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormCuenta({ cuenta, alListo }: { cuenta: Cuenta | null; alListo: () => void }) {
  const [d, setD] = useState({ codigo: cuenta?.codigo ?? '', nombre: cuenta?.nombre ?? '', rubroGestion: cuenta?.rubroGestion ?? '', imputable: cuenta?.imputable ?? true, activo: cuenta?.activo ?? true });
  const m = useMutation({
    mutationFn: () => (cuenta ? api(`/contabilidad/cuentas/${cuenta.id}`, { metodo: 'PATCH', cuerpo: { nombre: d.nombre, rubroGestion: d.rubroGestion || null, activo: d.activo } }) : api('/contabilidad/cuentas', { cuerpo: { ...d, rubroGestion: d.rubroGestion || null } })),
    onSuccess: alListo,
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {!cuenta && <Campo etiqueta="Código" ayuda="Debajo de un rubro existente, ej. 5.2.10"><Entrada value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value })} required autoFocus /></Campo>}
      <Campo etiqueta="Nombre"><Entrada value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} required /></Campo>
      <Campo etiqueta="Rubro del EERR de gestión" ayuda="Ej. Oficinas > Alquiler. Así se agrupa en el tablero de gestión."><Entrada value={d.rubroGestion} onChange={(e) => setD({ ...d, rubroGestion: e.target.value })} /></Campo>
      {!cuenta && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.imputable} onChange={(e) => setD({ ...d, imputable: e.target.checked })} /> Recibe asientos (desmarcar si es un rubro que agrupa)</label>}
      {cuenta && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Cuenta activa</label>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{cuenta ? 'Guardar' : 'Crear cuenta'}</Boton></div>
    </form>
  );
}
