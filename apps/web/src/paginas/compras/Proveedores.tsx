import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { descargarCsv } from '../../lib/exportar';
import { useSesion } from '../../lib/sesion';
import type { Cuenta } from '../contabilidad/Contabilidad';
import type { Proveedor, RegimenGanancias } from './Compras';

export function Proveedores() {
  const { puede, sociedad } = useSesion();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const plan = useQuery({ queryKey: ['conta-cuentas', sociedad?.id], enabled: puede('contabilidad:ver'), queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const [editar, setEditar] = useState<Proveedor | 'nuevo' | null>(null);
  const [importar, setImportar] = useState(false);
  const [buscar, setBuscar] = useState('');
  const filas = (q.data ?? []).filter((p) => !buscar || `${p.nombre} ${p.razonSocial ?? ''} ${p.identificacionFiscal ?? ''}`.toLowerCase().includes(buscar.toLowerCase())).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const cuentaDe = new Map((plan.data ?? []).map((c) => [c.id, c]));
  return (
    <>
      <Encabezado titulo="Proveedores" descripcion="Datos fiscales, plazo de pago y a qué cuenta de gasto van sus facturas." acciones={puede('compras:editar') && <><Boton variante="secundario" onClick={() => setImportar(true)}>Importar desde APPLYSYS</Boton><Boton onClick={() => setEditar('nuevo')}>Nuevo proveedor</Boton></>} />
      <div className="mb-3 w-72"><Campo etiqueta="Buscar"><Entrada value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre o CUIT" /></Campo></div>
      <Tabla
        filas={filas}
        clave={(p) => p.id}
        alClicFila={puede('compras:editar') ? setEditar : undefined}
        vacio="No hay proveedores cargados."
        columnas={[
          { titulo: 'Proveedor', celda: (p) => <><span className="font-medium">{p.nombre}</span>{p.razonSocial && <span className="block text-xs text-texto-suave">{p.razonSocial}</span>}</> },
          { titulo: 'CUIT', celda: (p) => p.identificacionFiscal ?? <span className="text-atencion">Falta</span> },
          { titulo: 'Gasto', celda: (p) => (p.cuentaGastoId ? cuentaDe.get(p.cuentaGastoId)?.nombre : <span className="text-texto-suave">Sin asignar</span>) },
          { titulo: 'Plazo', numerica: true, celda: (p) => `${p.plazoPagoDias} días` },
          { titulo: '', celda: (p) => <span className="flex items-center gap-3">{p.sueldos && <Insignia>Sueldos</Insignia>}{p.sujetoRetencion && <Insignia>Retención Ganancias</Insignia>}{!p.activo && <Insignia>Inactivo</Insignia>}<Link onClick={(e) => e.stopPropagation()} to={`/compras/cuenta-corriente?proveedor=${p.id}`} className="text-tinta hover:underline">Cuenta corriente</Link></span> },
        ]}
      />
      <Dialogo abierto={importar} titulo="Importar proveedores desde APPLYSYS" alCerrar={() => setImportar(false)} ancho="max-w-2xl">
        <ImportarApplysys alListo={() => qc.invalidateQueries({ queryKey: ['compras-proveedores'] })} />
      </Dialogo>
      <Dialogo abierto={!!editar} titulo={editar === 'nuevo' ? 'Nuevo proveedor' : editar ? editar.nombre : ''} alCerrar={() => setEditar(null)} ancho="max-w-2xl">
        {editar && <FormProveedor proveedor={editar === 'nuevo' ? null : editar} cuentas={(plan.data ?? []).filter((c) => c.imputable && c.activo && c.codigo.startsWith('5'))} alListo={() => { qc.invalidateQueries({ queryKey: ['compras-proveedores'] }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormProveedor({ proveedor, cuentas, alListo }: { proveedor: Proveedor | null; cuentas: Cuenta[]; alListo: () => void }) {
  const [d, setD] = useState({ nombre: proveedor?.nombre ?? '', razonSocial: proveedor?.razonSocial ?? '', identificacionFiscal: proveedor?.identificacionFiscal ?? '', condicionIva: proveedor?.condicionIva ?? 'Responsable inscripto', cuentaGastoId: proveedor?.cuentaGastoId ?? '', email: proveedor?.email ?? '', cbu: proveedor?.cbu ?? '', plazoPagoDias: String(proveedor?.plazoPagoDias ?? 30), sujetoRetencion: proveedor?.sujetoRetencion ?? false, regimenGanancias: String(proveedor?.regimenGanancias ?? '94'), inscriptoGanancias: proveedor?.inscriptoGanancias ?? true, exclusionGananciasHasta: proveedor?.exclusionGananciasHasta ?? '', sueldos: proveedor?.sueldos ?? false, activo: proveedor?.activo ?? true });
  const regimenes = useQuery({ queryKey: ['compras-regimenes'], queryFn: () => api<RegimenGanancias[]>('/compras/regimenes-ganancias') });
  const unicos = [...new Map((regimenes.data ?? []).filter((r) => r.verificado).map((r) => [r.codigo, r])).values()];
  const set = (k: keyof typeof d) => ({ value: String(d[k]), onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  const m = useMutation({ mutationFn: () => api(proveedor ? `/compras/proveedores/${proveedor.id}` : '/compras/proveedores', { metodo: proveedor ? 'PATCH' : 'POST', cuerpo: { ...d, cuentaGastoId: d.cuentaGastoId || null, plazoPagoDias: Number(d.plazoPagoDias), regimenGanancias: d.sujetoRetencion ? Number(d.regimenGanancias) : null, exclusionGananciasHasta: d.exclusionGananciasHasta || null } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre"><Entrada {...set('nombre')} required autoFocus /></Campo>
        <Campo etiqueta="Razón social"><Entrada {...set('razonSocial')} /></Campo>
        <Campo etiqueta="CUIT"><Entrada {...set('identificacionFiscal')} /></Campo>
        <Campo etiqueta="Condición frente al IVA"><Selector {...set('condicionIva')}><option>Responsable inscripto</option><option>Monotributo</option><option>Exento</option><option>Proveedor del exterior</option></Selector></Campo>
        <Campo etiqueta="Email"><Entrada type="email" {...set('email')} /></Campo>
        <Campo etiqueta="CBU o alias"><Entrada {...set('cbu')} /></Campo>
        <Campo etiqueta="Plazo de pago (días)"><Entrada type="number" min={0} max={365} {...set('plazoPagoDias')} /></Campo>
        <Campo etiqueta="Cuenta de gasto"><Selector {...set('cuentaGastoId')}><option value="">Sin asignar</option>{cuentas.map((c) => <option key={c.id} value={c.id}>{c.codigo} {c.nombre}</option>)}</Selector></Campo>
      </div>
      <fieldset className="space-y-3 rounded border border-linea p-3">
        <legend className="px-1 text-sm font-medium">Retención de Ganancias (RG 830)</legend>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.sujetoRetencion} onChange={(e) => setD({ ...d, sujetoRetencion: e.target.checked })} /> Se le retiene Ganancias al pagarle</label>
        {d.sujetoRetencion && (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3"><Campo etiqueta="Concepto por el que se le paga"><Selector {...set('regimenGanancias')}>{unicos.map((r) => <option key={r.codigo} value={r.codigo}>{r.codigo} · {r.concepto}</option>)}</Selector></Campo></div>
            <Campo etiqueta="Ganancias"><Selector value={d.inscriptoGanancias ? 'si' : 'no'} onChange={(e) => setD({ ...d, inscriptoGanancias: e.target.value === 'si' })}><option value="si">Inscripto</option><option value="no">No inscripto</option></Selector></Campo>
            <Campo etiqueta="Exclusión vigente hasta" ayuda="Si presentó certificado"><Entrada type="date" {...set('exclusionGananciasHasta')} /></Campo>
          </div>
        )}
      </fieldset>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.sueldos} onChange={(e) => setD({ ...d, sueldos: e.target.checked })} /> Es de sueldos (sueldos, cargas sociales o retenciones de Ganancias): también aparece en la pestaña Sueldos</label>
      {proveedor && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Proveedor activo</label>}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{proveedor ? 'Guardar' : 'Crear proveedor'}</Boton></div>
    </form>
  );
}

interface ResultadoImportacion { nuevos: number; actualizados: number; descartados: number; revisar: { nombre: string; cuit: string | null; codigos: string; motivos: string[] }[] }

function ImportarApplysys({ alListo }: { alListo: () => void }) {
  const [filas, setFilas] = useState<Record<string, unknown>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({ mutationFn: () => api<ResultadoImportacion>('/compras/proveedores/importar-applysys', { cuerpo: { filas } }), onSuccess: alListo });
  const leer = async (f: File) => {
    setError(null);
    setFilas(null);
    m.reset();
    try {
      const { default: leerExcel } = await import('read-excel-file');
      const [enc, ...resto] = (await leerExcel(f)) as unknown[][];
      if (!enc?.includes('ProveedorCodigo') || !enc.includes('GananciaRetencionConcepto')) return setError('No parece el export "Proveedores. Cartera" de APPLYSYS: faltan las columnas ProveedorCodigo y GananciaRetencionConcepto.');
      setFilas(resto.map((r) => Object.fromEntries(enc.map((h, i) => [String(h), r[i] ?? null]))));
    } catch {
      setError('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx).');
    }
  };
  const exportar = (r: ResultadoImportacion) => descargarCsv('proveedores-a-revisar.csv', [['Proveedor', 'CUIT', 'Código APPLYSYS', 'Qué revisar'], ...r.revisar.map((x) => [x.nombre, x.cuit ?? '', x.codigos, x.motivos.join(' | ')])]);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-texto-suave">En APPLYSYS: Compras → Proveedor → Exportaciones de Proveedores → "Proveedores. Cartera" → Exportar. Se toma la condición de IVA, la inscripción en Ganancias y el concepto de retención (Servicios = 94, Bienes = 78, Honorarios = 119, Alquileres = 31). No se cargan los que no son proveedores (impuestos, sueldos, tesorería) y los repetidos por CUIT se unen. Se puede importar más de una vez: actualiza.</p>
      <input type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded file:border-0 file:bg-tinta file:px-3 file:py-1.5 file:text-white" onChange={(e) => e.target.files?.[0] && leer(e.target.files[0])} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      {m.data ? (
        <>
          <Aviso tipo="ok">Listo: {m.data.nuevos} proveedores nuevos y {m.data.actualizados} actualizados ({m.data.descartados} filas no eran proveedores). {m.data.revisar.length} conviene revisarlos antes de pagarles.</Aviso>
          {m.data.revisar.length > 0 && (
            <>
              <ul className="max-h-64 divide-y divide-linea overflow-y-auto rounded border border-linea">
                {m.data.revisar.map((x) => <li key={x.codigos} className="px-3 py-1.5"><span className="font-medium">{x.nombre}</span> <span className="text-texto-suave">{x.cuit ?? ''}</span><ul className="list-disc pl-5 text-xs text-texto-suave">{x.motivos.map((t) => <li key={t}>{t}</li>)}</ul></li>)}
              </ul>
              <div className="flex justify-end"><Boton variante="secundario" onClick={() => exportar(m.data!)}>Descargar la lista para revisar</Boton></div>
            </>
          )}
        </>
      ) : (
        filas && <div className="flex items-center justify-between"><p>El archivo tiene <b>{filas.length}</b> filas.</p><Boton onClick={() => m.mutate()} ocupado={m.isPending}>Importar</Boton></div>
      )}
    </div>
  );
}
