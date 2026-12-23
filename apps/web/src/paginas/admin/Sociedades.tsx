import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { Aviso, Boton, Campo, Dialogo, Encabezado, Entrada, Insignia, mensajeDeError, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, porcentaje } from '../../lib/formato';
import { useSesion, type Sociedad } from '../../lib/sesion';

interface Accionista { id: string; nombre: string }
interface Participacion { id: string; accionistaId: string | null; sociedadDuenaId: string | null; sociedadPoseidaId: string; porcentaje: string; vigenteDesde: string; vigenteHasta: string | null }
interface Efectiva { accionista: string; sociedad: string; sociedadId: string; porcentaje: number }

export function Sociedades() {
  const { puede } = useSesion();
  const qc = useQueryClient();
  const sociedades = useQuery({ queryKey: ['sociedades'], queryFn: () => api<Sociedad[]>('/sociedades') });
  const accionistas = useQuery({ queryKey: ['accionistas'], queryFn: () => api<Accionista[]>('/accionistas') });
  const participaciones = useQuery({ queryKey: ['participaciones'], queryFn: () => api<Participacion[]>('/participaciones') });
  const efectivas = useQuery({ queryKey: ['participaciones-efectivas'], queryFn: () => api<Efectiva[]>('/participaciones/efectivas') });
  const [dialogo, setDialogo] = useState<'sociedad' | 'accionista' | 'participacion' | null>(null);
  const [editar, setEditar] = useState<Sociedad | null>(null);
  const editable = puede('plataforma:sociedades_editar');
  const nombre = (id: string | null) => sociedades.data?.find((s) => s.id === id)?.nombreCorto ?? accionistas.data?.find((a) => a.id === id)?.nombre ?? '';
  const refrescar = () => qc.invalidateQueries({ predicate: (q) => ['sociedades', 'accionistas', 'participaciones', 'participaciones-efectivas'].includes(String(q.queryKey[0])) });

  return (
    <>
      <Encabezado titulo="Sociedades y accionistas" descripcion="Las sociedades del grupo, quién es dueño de cada una y la participación que resulta de la cascada." acciones={editable && <Boton variante="secundario" onClick={() => setDialogo('sociedad')}>Nueva sociedad</Boton>} />
      <Tabla
        filas={sociedades.data ?? []}
        clave={(s) => s.id}
        alClicFila={editable ? setEditar : undefined}
        vacio="Todavía no hay sociedades."
        columnas={[
          { titulo: 'Sociedad', celda: (s) => <><span className="font-medium">{s.razonSocial}</span><span className="block text-texto-suave">{s.codigo}</span></> },
          { titulo: 'País', celda: (s) => s.pais },
          { titulo: 'Identificación fiscal', celda: (s) => s.identificacionFiscal ?? '' },
          { titulo: 'Moneda funcional', celda: (s) => s.monedaFuncional },
          { titulo: 'Estado', celda: (s) => (s.activa ? <Insignia tono="positivo">Activa</Insignia> : <Insignia>Inactiva</Insignia>) },
        ]}
      />

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2>Participaciones directas</h2>
            {editable && (
              <div className="flex gap-2">
                <Boton variante="secundario" onClick={() => setDialogo('accionista')}>Nuevo accionista</Boton>
                <Boton variante="secundario" onClick={() => setDialogo('participacion')}>Nueva participación</Boton>
              </div>
            )}
          </div>
          <Tabla
            filas={participaciones.data ?? []}
            clave={(p) => p.id}
            vacio="Cargá quién es dueño de cada sociedad para ver la vista consolidada."
            columnas={[
              { titulo: 'Dueño', celda: (p) => nombre(p.accionistaId ?? p.sociedadDuenaId) },
              { titulo: 'Sociedad', celda: (p) => nombre(p.sociedadPoseidaId) },
              { titulo: '%', numerica: true, celda: (p) => porcentaje(p.porcentaje, 2) },
              { titulo: 'Desde', celda: (p) => fecha(p.vigenteDesde) },
            ]}
          />
        </section>
        <section>
          <h2 className="mb-3">Participación efectiva por accionista</h2>
          <Tabla
            filas={efectivas.data ?? []}
            clave={(e) => e.accionista + e.sociedadId}
            vacio="Aparece cuando haya participaciones cargadas."
            columnas={[
              { titulo: 'Accionista', celda: (e) => e.accionista },
              { titulo: 'Sociedad', celda: (e) => e.sociedad },
              { titulo: '% efectivo', numerica: true, celda: (e) => porcentaje(e.porcentaje, 2) },
            ]}
          />
        </section>
      </div>

      <Dialogo abierto={!!editar} titulo={editar ? `Datos de ${editar.nombreCorto}` : ''} alCerrar={() => setEditar(null)}>
        {editar && <FormDatosSociedad s={editar} alListo={() => { refrescar(); setEditar(null); }} />}
      </Dialogo>
      <Dialogo abierto={dialogo === 'sociedad'} titulo="Nueva sociedad" alCerrar={() => setDialogo(null)}>
        <FormSociedad alListo={() => { refrescar(); setDialogo(null); }} />
      </Dialogo>
      <Dialogo abierto={dialogo === 'accionista'} titulo="Nuevo accionista" alCerrar={() => setDialogo(null)}>
        <FormAccionista alListo={() => { refrescar(); setDialogo(null); }} />
      </Dialogo>
      <Dialogo abierto={dialogo === 'participacion'} titulo="Nueva participación" alCerrar={() => setDialogo(null)}>
        <FormParticipacion accionistas={accionistas.data ?? []} sociedades={sociedades.data ?? []} alListo={() => { refrescar(); setDialogo(null); }} />
      </Dialogo>
    </>
  );
}

/** Razón social, domicilio e Ingresos Brutos: van impresos en los recibos. */
function FormDatosSociedad({ s, alListo }: { s: Sociedad; alListo: () => void }) {
  const [d, setD] = useState({ razonSocial: s.razonSocial, identificacionFiscal: s.identificacionFiscal ?? '', domicilio: s.domicilio ?? '', ingresosBrutos: s.ingresosBrutos ?? '' });
  const m = useMutation({ mutationFn: () => api(`/sociedades/${s.id}`, { metodo: 'PATCH', cuerpo: { ...d, domicilio: d.domicilio || null, ingresosBrutos: d.ingresosBrutos || null } }), onSuccess: alListo });
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Razón social" ayuda="Como figura en ARCA"><Entrada {...campo('razonSocial')} /></Campo>
      <Campo etiqueta="Identificación fiscal"><Entrada {...campo('identificacionFiscal')} /></Campo>
      <Campo etiqueta="Domicilio" ayuda="Va impreso en los recibos"><Entrada {...campo('domicilio')} /></Campo>
      <Campo etiqueta="Ingresos Brutos" ayuda="Número de inscripción"><Entrada {...campo('ingresosBrutos')} /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Guardar</Boton></div>
    </form>
  );
}

function FormSociedad({ alListo }: { alListo: () => void }) {
  const [d, setD] = useState({ codigo: '', razonSocial: '', nombreCorto: '', pais: 'CO', identificacionFiscal: '', monedaFuncional: 'COP' });
  const m = useMutation({ mutationFn: () => api('/sociedades', { cuerpo: d }), onSuccess: alListo });
  const campo = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value }) });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Razón social"><Entrada {...campo('razonSocial')} autoFocus /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombre corto"><Entrada {...campo('nombreCorto')} /></Campo>
        <Campo etiqueta="Código" ayuda="Ej. OCT-CO"><Entrada {...campo('codigo')} /></Campo>
        <Campo etiqueta="País"><Selector {...campo('pais')}><option value="AR">Argentina</option><option value="MX">México</option><option value="CO">Colombia</option></Selector></Campo>
        <Campo etiqueta="Moneda funcional"><Selector {...campo('monedaFuncional')}><option>ARS</option><option>MXN</option><option>COP</option><option>USD</option></Selector></Campo>
      </div>
      <Campo etiqueta="Identificación fiscal" ayuda="CUIT, RFC o NIT"><Entrada {...campo('identificacionFiscal')} /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending}>Crear sociedad</Boton></div>
    </form>
  );
}

function FormAccionista({ alListo }: { alListo: () => void }) {
  const [nombre, setNombre] = useState('');
  const m = useMutation({ mutationFn: () => api('/accionistas', { cuerpo: { nombre } }), onSuccess: alListo });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Nombre"><Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus /></Campo>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending} disabled={nombre.length < 2}>Crear accionista</Boton></div>
    </form>
  );
}

function FormParticipacion({ accionistas, sociedades, alListo }: { accionistas: Accionista[]; sociedades: Sociedad[]; alListo: () => void }) {
  const [duena, setDuena] = useState('');
  const [poseida, setPoseida] = useState(sociedades[0]?.id ?? '');
  const [pct, setPct] = useState('');
  const [desde, setDesde] = useState('2027-01-01');
  const esSociedad = sociedades.some((s) => s.id === duena);
  const m = useMutation({
    mutationFn: () => api('/participaciones', { cuerpo: { accionistaId: esSociedad ? null : duena, sociedadDuenaId: esSociedad ? duena : null, sociedadPoseidaId: poseida, porcentaje: Number(pct.replace(',', '.')) / 100, vigenteDesde: desde } }),
    onSuccess: alListo,
  });
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <Campo etiqueta="Dueño">
        <Selector value={duena} onChange={(e) => setDuena(e.target.value)}>
          <option value="">Elegí…</option>
          <optgroup label="Accionistas">{accionistas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</optgroup>
          <optgroup label="Sociedades">{sociedades.map((s) => <option key={s.id} value={s.id}>{s.nombreCorto}</option>)}</optgroup>
        </Selector>
      </Campo>
      <Campo etiqueta="Sociedad">
        <Selector value={poseida} onChange={(e) => setPoseida(e.target.value)}>{sociedades.map((s) => <option key={s.id} value={s.id}>{s.nombreCorto}</option>)}</Selector>
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Porcentaje" ayuda="Ej. 51,95"><Entrada inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></Campo>
        <Campo etiqueta="Vigente desde"><Entrada type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
      </div>
      <div className="flex justify-end"><Boton type="submit" ocupado={m.isPending} disabled={!duena || !poseida || !pct}>Guardar</Boton></div>
    </form>
  );
}
