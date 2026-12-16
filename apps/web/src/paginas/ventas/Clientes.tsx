import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { useSesion } from '../../lib/sesion';
import type { Cliente } from '../../lib/ventas';

interface Servicio { id: string; clienteId: string; descripcion: string; ordenCompra: string | null; activo: boolean }

export function Clientes() {
  const { puede, sociedades } = useSesion();
  const qc = useQueryClient();
  const clientes = useQuery({ queryKey: ['ventas-clientes'], queryFn: () => api<Cliente[]>('/ventas/clientes') });
  const servicios = useQuery({ queryKey: ['ventas-servicios'], queryFn: () => api<Servicio[]>('/ventas/servicios') });
  const [editar, setEditar] = useState<Cliente | 'nuevo' | null>(null);
  const [q, setQ] = useState('');
  const editable = puede('ventas:editar');
  const filas = (clientes.data ?? []).filter((c) => !q || `${c.nombre} ${c.razonSocial ?? ''} ${c.identificacionFiscal ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <Encabezado titulo="Clientes" descripcion="Datos fiscales, plazo de pago y moneda de facturación de cada cliente, con sus servicios." acciones={editable && <Boton onClick={() => setEditar('nuevo')}>Nuevo cliente</Boton>} />
      <div className="mb-3 w-72"><Campo etiqueta="Buscar"><Entrada value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, razón social o CUIT" /></Campo></div>
      <Tabla
        filas={filas}
        clave={(c) => c.id}
        alClicFila={editable ? setEditar : undefined}
        vacio="No hay clientes. Se crean solos al importar el Gantt, o cargalos a mano."
        columnas={[
          { titulo: 'Cliente', celda: (c) => <><span className="font-medium">{c.nombre}</span>{c.razonSocial && <span className="block text-xs text-texto-suave">{c.razonSocial}</span>}</> },
          { titulo: 'Sociedad', celda: (c) => sociedades.find((s) => s.id === c.sociedadId)?.nombreCorto ?? '' },
          { titulo: 'CUIT / RFC', celda: (c) => c.identificacionFiscal ?? <span className="text-atencion">Falta</span> },
          { titulo: 'Plazo', numerica: true, celda: (c) => `${c.plazoPagoDias} días` },
          { titulo: 'Moneda', celda: (c) => c.monedaFacturacion },
          { titulo: 'Servicios', celda: (c) => (servicios.data ?? []).filter((s) => s.clienteId === c.id && s.activo).length },
          { titulo: '', celda: (c) => <span className="flex items-center gap-3">{!c.activo && <Insignia>Inactivo</Insignia>}<Link onClick={(e) => e.stopPropagation()} to={`/ventas/cuenta-corriente?cliente=${c.id}`} className="text-tinta hover:underline">Cuenta corriente</Link></span> },
        ]}
      />
      <Dialogo abierto={!!editar} titulo={editar === 'nuevo' ? 'Nuevo cliente' : editar ? editar.nombre : ''} alCerrar={() => setEditar(null)} ancho="max-w-2xl">
        {editar && <FormCliente cliente={editar === 'nuevo' ? null : editar} servicios={(servicios.data ?? []).filter((s) => editar !== 'nuevo' && s.clienteId === editar.id)} alListo={() => { qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith('ventas') }); setEditar(null); }} />}
      </Dialogo>
    </>
  );
}

function FormCliente({ cliente, servicios, alListo }: { cliente: Cliente | null; servicios: Servicio[]; alListo: () => void }) {
  const { sociedades, sociedad } = useSesion();
  const [d, setD] = useState({
    sociedadId: cliente?.sociedadId ?? sociedad?.id ?? sociedades[0]?.id ?? '',
    nombre: cliente?.nombre ?? '',
    razonSocial: cliente?.razonSocial ?? '',
    identificacionFiscal: cliente?.identificacionFiscal ?? '',
    condicionIva: cliente?.condicionIva ?? 'Responsable inscripto',
    email: cliente?.email ?? '',
    plazoPagoDias: String(cliente?.plazoPagoDias ?? 30),
    monedaFacturacion: cliente?.monedaFacturacion ?? 'USD',
    recibeFce: cliente?.recibeFce ?? false,
    motivoSinFce: cliente?.motivoSinFce ?? '',
    notas: cliente?.notas ?? '',
    activo: cliente?.activo ?? true,
  });
  const [nuevoServicio, setNuevoServicio] = useState('');
  const set = (k: keyof typeof d) => ({ value: String(d[k]), onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const m = useMutation({ mutationFn: () => api(cliente ? `/ventas/clientes/${cliente.id}` : '/ventas/clientes', { metodo: cliente ? 'PATCH' : 'POST', cuerpo: { ...d, plazoPagoDias: Number(d.plazoPagoDias), motivoSinFce: d.recibeFce && d.motivoSinFce ? d.motivoSinFce : null } }), onSuccess: alListo });
  const sv = useMutation({ mutationFn: () => api('/ventas/servicios', { cuerpo: { clienteId: cliente!.id, descripcion: nuevoServicio } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {(m.isError || sv.isError) && <Aviso tipo="error">{mensajeDeError(m.error ?? sv.error)}</Aviso>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre" ayuda="Como lo llaman en el día a día"><Entrada {...set('nombre')} required autoFocus /></Campo>
        <Campo etiqueta="Razón social"><Entrada {...set('razonSocial')} /></Campo>
        <Campo etiqueta="CUIT / RFC / NIT"><Entrada {...set('identificacionFiscal')} /></Campo>
        <Campo etiqueta="Condición frente al IVA"><Selector {...set('condicionIva')}><option>Responsable inscripto</option><option>Exento</option><option>Monotributo</option><option>Consumidor final</option><option>Cliente del exterior</option></Selector></Campo>
        <Campo etiqueta="Sociedad que factura"><Selector {...set('sociedadId')} disabled={!!cliente}>{sociedades.map((s) => <option key={s.id} value={s.id}>{s.nombreCorto}</option>)}</Selector></Campo>
        <Campo etiqueta="Email de facturación"><Entrada type="email" {...set('email')} /></Campo>
        <Campo etiqueta="Plazo de pago (días)"><Entrada type="number" min={0} max={365} {...set('plazoPagoDias')} /></Campo>
        <Campo etiqueta="Moneda de facturación"><Selector {...set('monedaFacturacion')}><option>USD</option><option>ARS</option><option>MXN</option><option>COP</option></Selector></Campo>
      </div>
      <fieldset className="space-y-2 rounded border border-linea p-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.recibeFce} onChange={(e) => setD({ ...d, recibeFce: e.target.checked })} /> Gran empresa: recibe Factura de Crédito Electrónica MiPyME</label>
        {d.recibeFce && <Campo etiqueta="No acepta FCE porque…" ayuda="Dejalo vacío si la acepta. Si el cliente pide factura común por sus impuestos, escribí el motivo."><Entrada {...set('motivoSinFce')} /></Campo>}
      </fieldset>
      <Campo etiqueta="Notas"><Entrada {...set('notas')} /></Campo>
      {cliente && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Cliente activo</label>
      )}
      {cliente && (
        <section className="border-t border-linea pt-4">
          <h3 className="mb-2 text-sm font-medium">Servicios</h3>
          <ul className="mb-2 text-sm">{servicios.map((s) => <li key={s.id} className="py-0.5">{s.descripcion}{!s.activo && ' (inactivo)'}</li>)}</ul>
          <div className="flex gap-2"><Entrada value={nuevoServicio} onChange={(e) => setNuevoServicio(e.target.value)} placeholder="Nuevo servicio" aria-label="Nuevo servicio" /><Boton variante="secundario" type="button" disabled={nuevoServicio.length < 2} ocupado={sv.isPending} onClick={() => sv.mutate()}>Agregar</Boton></div>
        </section>
      )}
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>{cliente ? 'Guardar cambios' : 'Crear cliente'}</Boton></div>
    </form>
  );
}
