import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import type { CuentaTesoreria } from '../../lib/caja';
import { fecha, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Cuenta } from '../contabilidad/Contabilidad';

const TIPOS: Record<string, string> = { banco: 'Banco', caja: 'Caja', inversion: 'Inversión', tarjeta: 'Tarjeta', exterior: 'Exterior' };

export function Cuentas() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['caja-cuentas', sociedad?.id], queryFn: () => api<CuentaTesoreria[]>('/caja/cuentas') });
  const [editar, setEditar] = useState<CuentaTesoreria | 'nueva' | null>(null);
  return (
    <>
      <Encabezado titulo="Bancos y cajas" descripcion="Cada cuenta con su saldo. El saldo inicial es el de la fecha desde la que se cargan movimientos." acciones={puede('caja:editar') && <Boton onClick={() => setEditar('nueva')}>Nueva cuenta</Boton>} />
      <Tabla
        filas={q.data ?? []}
        clave={(c) => c.id}
        alClicFila={puede('caja:editar') ? setEditar : undefined}
        vacio="No hay cuentas."
        columnas={[
          { titulo: 'Cuenta', celda: (c) => <>{c.nombre} {!c.activo && <Insignia>Inactiva</Insignia>}</> },
          { titulo: 'Tipo', celda: (c) => TIPOS[c.tipo] ?? c.tipo },
          { titulo: 'Moneda', celda: (c) => c.moneda },
          { titulo: 'Movimientos', numerica: true, celda: (c) => c.movimientos },
          { titulo: 'Último', celda: (c) => fecha(c.ultimoMovimiento) },
          { titulo: 'Saldo', numerica: true, celda: (c) => numero(c.saldo) },
        ]}
      />
      <Dialogo abierto={!!editar} titulo={editar === 'nueva' ? 'Nueva cuenta' : editar ? editar.nombre : ''} alCerrar={() => setEditar(null)}>
        {editar && <FormCuenta cuenta={editar === 'nueva' ? null : editar} alListo={() => { qc.invalidateQueries({ queryKey: ['caja-cuentas'] }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormCuenta({ cuenta, alListo }: { cuenta: CuentaTesoreria | null; alListo: () => void }) {
  const { puede } = useSesion();
  const plan = useQuery({ queryKey: ['conta-cuentas'], enabled: puede('contabilidad:ver'), queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const [d, setD] = useState({ nombre: cuenta?.nombre ?? '', tipo: cuenta?.tipo ?? 'banco', moneda: cuenta?.moneda ?? 'ARS', cuentaContableId: cuenta?.cuentaContableId ?? '', saldoInicial: cuenta?.saldoInicial ?? '0', fechaSaldoInicial: cuenta?.fechaSaldoInicial ?? '', activo: cuenta?.activo ?? true });
  const set = (k: keyof typeof d) => ({ value: String(d[k]), onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const m = useMutation({ mutationFn: () => api(cuenta ? `/caja/cuentas/${cuenta.id}` : '/caja/cuentas', { metodo: cuenta ? 'PATCH' : 'POST', cuerpo: { ...d, cuentaContableId: d.cuentaContableId || null, fechaSaldoInicial: d.fechaSaldoInicial || null, saldoInicial: Number(String(d.saldoInicial).replace(',', '.')) } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombre" ayuda="Como figura en los extractos"><Entrada {...set('nombre')} required /></Campo>
        <Campo etiqueta="Tipo"><Selector {...set('tipo')}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selector></Campo>
        <Campo etiqueta="Moneda"><Selector {...set('moneda')}><option>ARS</option><option>USD</option><option>MXN</option></Selector></Campo>
        <Campo etiqueta="Saldo inicial"><Entrada inputMode="decimal" {...set('saldoInicial')} /></Campo>
        <Campo etiqueta="Fecha del saldo inicial" ayuda="El saldo al cierre de ese día, como figura en el extracto. Se le suman los movimientos posteriores."><Entrada type="date" {...set('fechaSaldoInicial')} /></Campo>
      </div>
      {plan.data && (
        <Campo etiqueta="Cuenta contable">
          <Selector {...set('cuentaContableId')}>
            <option value="">Sin asignar</option>
            {plan.data.filter((c) => c.imputable && c.codigo.startsWith('1.1.01')).map((c) => <option key={c.id} value={c.id}>{c.codigo} {c.nombre}</option>)}
          </Selector>
        </Campo>
      )}
      {cuenta && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Cuenta activa</label>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{cuenta ? 'Guardar' : 'Crear cuenta'}</Boton></div>
    </form>
  );
}
