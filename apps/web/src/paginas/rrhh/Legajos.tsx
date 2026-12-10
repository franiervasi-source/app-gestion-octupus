import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, hoyIso, numero } from '../../lib/formato';
import { type Empleado, type FilaPayroll, leerHojaPayroll, MODALIDAD, periodoDeHoja } from '../../lib/rrhh';
import { useSesion } from '../../lib/sesion';

interface Sueldo { id: string; vigenteDesde: string; bruto: string; motivo: string | null }

export function Legajos() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const verSueldos = puede('rrhh:ver_sueldos');
  const q = useQuery({ queryKey: ['rrhh-empleados', sociedad?.id], queryFn: () => api<Empleado[]>('/rrhh/empleados') });
  const [editar, setEditar] = useState<Empleado | 'nuevo' | null>(null);
  const [importar, setImportar] = useState(false);
  const [f, setF] = useState({ q: '', inactivos: false });
  const refrescar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('rrhh') });
  const filas = (q.data ?? []).filter((e) => (f.inactivos || e.activo) && (!f.q || `${e.nombre} ${e.cuil ?? ''} ${e.puesto ?? ''}`.toLowerCase().includes(f.q.toLowerCase())));
  const masa = filas.reduce((a, e) => a + Number(e.sueldoVigente ?? 0), 0);
  return (
    <>
      <Encabezado
        titulo="Legajos"
        descripcion={verSueldos ? 'El personal de la sociedad con su sueldo bruto vigente.' : 'El personal de la sociedad. Los sueldos solo los ve quien tiene el permiso para verlos.'}
        acciones={puede('rrhh:editar') && (<>{verSueldos && <Boton variante="secundario" onClick={() => setImportar(true)}>Importar payroll</Boton>}<Boton onClick={() => setEditar('nuevo')}>Nuevo legajo</Boton></>)}
      />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-72"><Campo etiqueta="Buscar"><Entrada value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Nombre, CUIL o puesto" /></Campo></div>
        <label className="mb-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.inactivos} onChange={(e) => setF({ ...f, inactivos: e.target.checked })} /> Mostrar bajas</label>
        <p className="mb-2 ml-auto text-sm text-texto-suave">{filas.length} personas{verSueldos && masa > 0 && <> · masa salarial bruta $ {numero(masa, 0)}</>}</p>
      </div>
      <Tabla
        filas={filas}
        clave={(e) => e.id}
        alClicFila={setEditar}
        vacio="No hay legajos. Importá el Excel de payroll o cargalos a mano."
        columnas={[
          { titulo: 'Nombre', celda: (e) => <><span className="font-medium">{e.nombre}</span>{e.puesto && <span className="block text-xs text-texto-suave">{e.puesto}</span>}</> },
          { titulo: 'CUIL', celda: (e) => e.cuil ?? <span className="text-atencion">Falta</span> },
          { titulo: 'Ingreso', celda: (e) => fecha(e.fechaIngreso) },
          { titulo: 'Modalidad', celda: (e) => MODALIDAD[e.modalidad] },
          ...(verSueldos ? [{ titulo: 'Sueldo bruto', numerica: true, celda: (e: Empleado) => (e.sueldoVigente ? numero(e.sueldoVigente, 0) : '') }] : []),
          { titulo: '', celda: (e) => (!e.activo ? <Insignia>Baja {fecha(e.fechaEgreso)}</Insignia> : null) },
        ]}
      />
      <Dialogo abierto={!!editar} titulo={editar === 'nuevo' ? 'Nuevo legajo' : editar ? editar.nombre : ''} alCerrar={() => setEditar(null)} ancho="max-w-3xl">
        {editar && <FormLegajo empleado={editar === 'nuevo' ? null : editar} alListo={() => { refrescar(); setEditar(null); }} />}
      </Dialogo>
      <Dialogo abierto={importar} titulo="Importar el Excel de payroll" alCerrar={() => setImportar(false)} ancho="max-w-xl">
        <ImportarPayroll alListo={refrescar} />
      </Dialogo>
    </>
  );
}

function FormLegajo({ empleado, alListo }: { empleado: Empleado | null; alListo: () => void }) {
  const { puede } = useSesion();
  const editable = puede('rrhh:editar');
  const verSueldos = puede('rrhh:ver_sueldos');
  const [d, setD] = useState({ nombre: empleado?.nombre ?? '', cuil: empleado?.cuil ?? '', fechaIngreso: empleado?.fechaIngreso ?? hoyIso(), fechaEgreso: empleado?.fechaEgreso ?? '', puesto: empleado?.puesto ?? '', area: empleado?.area ?? '', modalidad: empleado?.modalidad ?? 'dependencia', convenio: empleado?.convenio ?? '', categoria: empleado?.categoria ?? '', email: empleado?.email ?? '', cbu: empleado?.cbu ?? '', obraSocial: empleado?.obraSocial ?? '', notas: empleado?.notas ?? '' });
  const set = (k: keyof typeof d) => ({ value: d[k], disabled: !editable, onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const m = useMutation({
    mutationFn: () => {
      const cuerpo = { ...d, cuil: d.cuil || null, fechaEgreso: d.fechaEgreso || null, activo: !d.fechaEgreso || d.fechaEgreso > hoyIso() };
      return api(empleado ? `/rrhh/empleados/${empleado.id}` : '/rrhh/empleados', { metodo: empleado ? 'PATCH' : 'POST', cuerpo });
    },
    onSuccess: alListo,
  });
  return (
    <div className="space-y-6">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
        {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2"><Campo etiqueta="Apellido y nombre"><Entrada {...set('nombre')} required /></Campo></div>
          <Campo etiqueta="CUIL"><Entrada {...set('cuil')} placeholder="20-12345678-6" /></Campo>
          <Campo etiqueta="Fecha de ingreso"><Entrada type="date" {...set('fechaIngreso')} required /></Campo>
          <Campo etiqueta="Fecha de egreso" ayuda="Vacío si sigue trabajando"><Entrada type="date" {...set('fechaEgreso')} /></Campo>
          <Campo etiqueta="Modalidad"><Selector {...set('modalidad')}>{Object.entries(MODALIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selector></Campo>
          <Campo etiqueta="Puesto"><Entrada {...set('puesto')} /></Campo>
          <Campo etiqueta="Área"><Entrada {...set('area')} /></Campo>
          <Campo etiqueta="Convenio"><Entrada {...set('convenio')} placeholder="Fuera de convenio" /></Campo>
          <Campo etiqueta="Categoría"><Entrada {...set('categoria')} /></Campo>
          <Campo etiqueta="Obra social"><Entrada {...set('obraSocial')} /></Campo>
          <Campo etiqueta="Email"><Entrada type="email" {...set('email')} /></Campo>
          <div className="sm:col-span-2"><Campo etiqueta="CBU"><Entrada {...set('cbu')} /></Campo></div>
        </div>
        <Campo etiqueta="Notas"><Entrada {...set('notas')} /></Campo>
        {editable && <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{empleado ? 'Guardar legajo' : 'Crear legajo'}</Boton></div>}
      </form>
      {empleado && verSueldos && <Sueldos empleado={empleado} />}
    </div>
  );
}

function Sueldos({ empleado }: { empleado: Empleado }) {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['rrhh-sueldos', empleado.id], queryFn: () => api<Sueldo[]>(`/rrhh/empleados/${empleado.id}/sueldos`) });
  const [d, setD] = useState({ vigenteDesde: hoyIso().slice(0, 8) + '01', bruto: '', motivo: '' });
  const m = useMutation({ mutationFn: () => api(`/rrhh/empleados/${empleado.id}/sueldos`, { cuerpo: { ...d, bruto: Number(d.bruto.replace(',', '.')) } }), onSuccess: () => { qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('rrhh') }); setD({ ...d, bruto: '', motivo: '' }); } });
  return (
    <section className="border-t border-linea pt-4">
      <h3 className="mb-2 text-sm font-medium">Sueldo bruto</h3>
      {m.isError && <div className="mb-2"><Aviso tipo="error">{mensajeDeError(m.error)}</Aviso></div>}
      <ul className="mb-3 divide-y divide-linea rounded border border-linea text-sm">
        {[...(q.data ?? [])].reverse().map((s) => <li key={s.id} className="flex justify-between px-3 py-1.5"><span>Desde {fecha(s.vigenteDesde)} <span className="text-texto-suave">{s.motivo}</span></span><span className="tabular-nums">$ {numero(s.bruto)}</span></li>)}
        {!q.data?.length && <li className="px-3 py-1.5 text-texto-suave">Sin sueldos cargados.</li>}
      </ul>
      {puede('rrhh:editar') && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="flex flex-wrap items-end gap-2">
          <Campo etiqueta="Vigente desde"><Entrada type="date" value={d.vigenteDesde} onChange={(e) => setD({ ...d, vigenteDesde: e.target.value })} /></Campo>
          <Campo etiqueta="Bruto"><Entrada inputMode="decimal" value={d.bruto} onChange={(e) => setD({ ...d, bruto: e.target.value })} required /></Campo>
          <div className="flex-1"><Campo etiqueta="Motivo"><Entrada value={d.motivo} onChange={(e) => setD({ ...d, motivo: e.target.value })} placeholder="Paritaria, ascenso…" /></Campo></div>
          <Boton type="submit" ocupado={m.isPending}>Agregar</Boton>
        </form>
      )}
    </section>
  );
}

function ImportarPayroll({ alListo }: { alListo: () => void }) {
  const [filas, setFilas] = useState<FilaPayroll[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api<{ empleadosNuevos: number; sueldosCargados: number; empleados: number; ultimoPeriodo: string; ausentesUltimoMes: string[] }>('/rrhh/importar', { cuerpo: { filas } }), onSuccess: alListo });
  const leer = async (f: File) => {
    setError(null);
    setFilas(null);
    m.reset();
    try {
      const { default: leerExcel, readSheetNames } = await import('read-excel-file');
      const porPeriodo = new Map<string, FilaPayroll[]>();
      for (const hoja of await readSheetNames(f)) {
        const p = periodoDeHoja(hoja);
        if (!p) continue;
        const r = leerHojaPayroll(p, (await leerExcel(f, { sheet: hoja })) as unknown[][]);
        if (r.length) porPeriodo.set(p, r); // si hay dos hojas del mismo mes, vale la última
      }
      const todas = [...porPeriodo.values()].flat();
      if (!todas.length) return setError('No encontré hojas de payroll con las columnas Nombre y Apellido, Fecha Ingreso y Sueldo Bruto Recibo.');
      setFilas(todas);
    } catch {
      setError('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).');
    }
  };
  const meses = filas ? [...new Set(filas.map((x) => x.periodo))].sort() : [];
  return (
    <div className="space-y-4 text-sm">
      <p className="text-texto-suave">Elegí el Excel de payroll (una hoja por mes). Se crean los legajos que falten y se arma el historial de sueldo bruto: un cambio cada vez que el bruto del mes es distinto al anterior. Las hojas de vacaciones y SAC se ignoran. Se puede importar las veces que haga falta.</p>
      <input type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {m.data ? (
        <>
          <Aviso tipo="ok">Listo: {m.data.empleados} personas, {m.data.empleadosNuevos} legajos nuevos y {m.data.sueldosCargados} cambios de sueldo cargados.</Aviso>
          {m.data.ausentesUltimoMes.length > 0 && <Aviso tipo="atencion">No figuran en el último mes ({m.data.ultimoPeriodo}): <b>{m.data.ausentesUltimoMes.join(', ')}</b>. Si se fueron, cargales la fecha de egreso en su legajo.</Aviso>}
        </>
      ) : (
        filas && (
          <>
            <p>Encontré <b>{new Set(filas.map((x) => x.nombre)).size}</b> personas en <b>{meses.length}</b> meses ({meses[0]} a {meses.at(-1)}).</p>
            <div className="flex justify-end"><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar</Boton></div>
          </>
        )
      )}
    </div>
  );
}
