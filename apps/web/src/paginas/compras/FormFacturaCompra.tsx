import { useMutation, useQuery } from '@tanstack/react-query';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Aviso, Boton, Campo, Entrada, mensajeDeError, Selector } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, hoyIso, moneda, numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import type { Cuenta } from '../contabilidad/Contabilidad';
import type { Proveedor } from './Compras';
import type { FacturaCompra } from './FacturasRecibidas';

/** Comprobantes como los lista APPLYSYS: cada uno fija tipo, letra y moneda. */
export const COMPROBANTES = [
  { id: 'FA', texto: 'Factura A', tipo: 'FC', letra: 'A', moneda: 'ARS' },
  { id: 'FB', texto: 'Factura B', tipo: 'FC', letra: 'B', moneda: 'ARS' },
  { id: 'FC', texto: 'Factura C', tipo: 'FC', letra: 'C', moneda: 'ARS' },
  { id: 'FUSD', texto: 'Factura en dólares (A)', tipo: 'FC', letra: 'A', moneda: 'USD' },
  { id: 'FE', texto: 'Factura E (del exterior)', tipo: 'FC', letra: 'E', moneda: 'USD' },
  { id: 'NCA', texto: 'Nota de crédito A', tipo: 'NC', letra: 'A', moneda: 'ARS' },
  { id: 'NCB', texto: 'Nota de crédito B', tipo: 'NC', letra: 'B', moneda: 'ARS' },
  { id: 'NCC', texto: 'Nota de crédito C', tipo: 'NC', letra: 'C', moneda: 'ARS' },
  { id: 'NDA', texto: 'Nota de débito A', tipo: 'ND', letra: 'A', moneda: 'ARS' },
] as const;

/** Tasas de IVA de una línea: las alícuotas vigentes más exento y no gravado. */
const TASAS = [
  { id: '21', texto: '21 %' },
  { id: '10.5', texto: '10,5 %' },
  { id: '27', texto: '27 %' },
  { id: '5', texto: '5 %' },
  { id: '2.5', texto: '2,5 %' },
  { id: '0', texto: '0 %' },
  { id: 'exento', texto: 'Exento' },
  { id: 'no_gravado', texto: 'No gravado' },
] as const;

export const JURISDICCIONES_IIBB: [string, string][] = [
  ['901', 'CABA'], ['902', 'Buenos Aires'], ['903', 'Catamarca'], ['904', 'Córdoba'], ['905', 'Corrientes'], ['906', 'Chaco'], ['907', 'Chubut'], ['908', 'Entre Ríos'],
  ['909', 'Formosa'], ['910', 'Jujuy'], ['911', 'La Pampa'], ['912', 'La Rioja'], ['913', 'Mendoza'], ['914', 'Misiones'], ['915', 'Neuquén'], ['916', 'Río Negro'],
  ['917', 'Salta'], ['918', 'San Juan'], ['919', 'San Luis'], ['920', 'Santa Cruz'], ['921', 'Santa Fe'], ['922', 'Santiago del Estero'], ['923', 'Tierra del Fuego'], ['924', 'Tucumán'],
];

interface Linea { clave: number; cuentaId: string; tasa: string; importe: string; iva: string; departamento: string; comentario: string }
interface Percepcion { clave: number; tipo: 'iibb' | 'iva'; jurisdiccion: string; importe: string }

const n = (v: string) => Number(v.replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.')) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
/** Importe calculado con coma decimal, como lo escribe el usuario. */
const texto2 = (x: number) => r2(x).toFixed(2).replace('.', ',');
const esGravada = (tasa: string) => tasa !== 'exento' && tasa !== 'no_gravado';
let proximaClave = 1;
const lineaVacia = (cuentaId = '', tasa = '21'): Linea => ({ clave: proximaClave++, cuentaId, tasa, importe: '', iva: '', departamento: '', comentario: '' });

export function FormFacturaCompra({ alListo }: { alListo: () => void }) {
  const { puede, sociedad } = useSesion();
  const provs = useQuery({ queryKey: ['compras-proveedores', sociedad?.id], queryFn: () => api<Proveedor[]>('/compras/proveedores') });
  const plan = useQuery({ queryKey: ['conta-cuentas', sociedad?.id], enabled: puede('contabilidad:ver'), queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const facs = useQuery({ queryKey: ['compras-facturas', sociedad?.id], queryFn: () => api<FacturaCompra[]>('/compras/facturas') });
  const [d, setD] = useState({ proveedorId: '', comprobante: 'FA', prefijo: '', numero: '', fecha: hoyIso(), fechaDdjj: hoyIso(), vencimiento: '', tipoCambio: '', detalle: '', aplicaA: '' });
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia()]);
  const [percs, setPercs] = useState<Percepcion[]>([]);
  const set = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => setD((v) => ({ ...v, [k]: e.target.value })) });
  const comp = COMPROBANTES.find((c) => c.id === d.comprobante)!;
  const prov = provs.data?.find((p) => p.id === d.proveedorId);
  // Gastos (5…) y bienes de uso: 123… en el plan de APPLYSYS, 1.2… en el plan base
  const cuentasGasto = useMemo(() => (plan.data ?? []).filter((c) => c.imputable && c.activo && (c.codigo.startsWith('5') || c.codigo.startsWith('123') || c.codigo.startsWith('1.2'))), [plan.data]);

  // Factura C o B: el IVA no se discrimina, así que la línea entra como no gravada
  const tasaPorDefecto = comp.letra === 'C' || comp.letra === 'B' || comp.letra === 'E' ? 'no_gravado' : '21';
  useEffect(() => setLineas((ls) => ls.map((l) => (l.importe || l.iva ? l : { ...l, tasa: tasaPorDefecto }))), [tasaPorDefecto]);
  // La cuenta del proveedor se sugiere en las líneas que no tienen cuenta
  useEffect(() => { if (prov?.cuentaGastoId) setLineas((ls) => ls.map((l) => (l.cuentaId ? l : { ...l, cuentaId: prov.cuentaGastoId! }))); }, [prov]);

  const cambiarLinea = (clave: number, cambio: Partial<Linea>, origen?: 'importe' | 'iva' | 'tasa') =>
    setLineas((ls) =>
      ls.map((l) => {
        if (l.clave !== clave) return l;
        const x = { ...l, ...cambio };
        if (!esGravada(x.tasa)) return { ...x, iva: '' };
        const a = Number(x.tasa);
        // Como en APPLYSYS: del importe sale el IVA; si se carga el IVA, sale el importe
        if ((origen === 'importe' || origen === 'tasa') && x.importe) return { ...x, iva: texto2((n(x.importe) * a) / 100) };
        if (origen === 'iva' && a > 0 && x.iva) return { ...x, importe: texto2((n(x.iva) * 100) / a) };
        return x;
      }),
    );
  const agregarLinea = () => setLineas((ls) => [...ls, lineaVacia(ls.at(-1)?.cuentaId || prov?.cuentaGastoId || '', ls.at(-1)?.tasa ?? tasaPorDefecto)]);

  const neto = lineas.filter((l) => esGravada(l.tasa)).reduce((a, l) => a + n(l.importe), 0);
  const noGravado = lineas.filter((l) => !esGravada(l.tasa)).reduce((a, l) => a + n(l.importe), 0);
  const iva = lineas.reduce((a, l) => a + n(l.iva), 0);
  const percepciones = percs.reduce((a, p) => a + n(p.importe), 0);
  const total = r2(neto + noGravado + iva + percepciones);
  const facturasProv = useMemo(() => (facs.data ?? []).filter((x) => x.proveedorId === d.proveedorId && x.tipo === 'FC' && !x.anulado), [facs.data, d.proveedorId]);
  const numeroCompleto = d.prefijo && d.numero ? `${d.prefijo.padStart(4, '0')}-${d.numero.padStart(8, '0')}` : '';

  const m = useMutation({
    mutationFn: () =>
      api('/compras/facturas', {
        cuerpo: {
          proveedorId: d.proveedorId,
          tipo: comp.tipo,
          letra: comp.letra,
          moneda: comp.moneda,
          numero: numeroCompleto,
          fecha: d.fecha,
          fechaDdjj: d.fechaDdjj || null,
          vencimiento: d.vencimiento || null,
          tipoCambio: comp.moneda === 'ARS' ? 1 : n(d.tipoCambio),
          detalle: d.detalle || null,
          aplicaA: comp.tipo === 'FC' ? null : d.aplicaA || null,
          lineas: lineas
            .filter((l) => n(l.importe) > 0)
            .map((l) => ({ cuentaId: l.cuentaId, tipoIva: esGravada(l.tasa) ? 'gravado' : l.tasa, alicuota: esGravada(l.tasa) ? Number(l.tasa) : 0, importe: n(l.importe), iva: n(l.iva), departamento: l.departamento || null, comentario: l.comentario || null })),
          percepciones: percs.filter((p) => n(p.importe) > 0).map((p) => ({ tipo: p.tipo, jurisdiccion: p.tipo === 'iibb' ? p.jurisdiccion : null, importe: n(p.importe) })),
        },
      }),
    onSuccess: alListo,
  });
  const faltaCuenta = lineas.some((l) => n(l.importe) > 0 && !l.cuentaId);

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }} className="space-y-5">
      {m.isError && <Aviso tipo="error">{mensajeDeError(m.error)}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        <div className="col-span-2 sm:col-span-3"><Campo etiqueta="Proveedor"><Selector {...set('proveedorId')} required><option value="">Elegí el proveedor</option>{provs.data?.filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.identificacionFiscal ? ` · ${p.identificacionFiscal}` : ''}</option>)}</Selector></Campo></div>
        <div className="col-span-2 sm:col-span-3"><Campo etiqueta="Comprobante"><Selector {...set('comprobante')}>{COMPROBANTES.map((c) => <option key={c.id} value={c.id}>{c.texto}</option>)}</Selector></Campo></div>
        <Campo etiqueta="Prefijo"><Entrada {...set('prefijo')} inputMode="numeric" maxLength={5} placeholder="0002" required /></Campo>
        <Campo etiqueta="Número"><Entrada {...set('numero')} inputMode="numeric" maxLength={8} placeholder="00004152" required /></Campo>
        <Campo etiqueta="Fecha"><Entrada type="date" {...set('fecha')} required /></Campo>
        <Campo etiqueta="Fecha DDJJ" ayuda="Período del libro IVA"><Entrada type="date" {...set('fechaDdjj')} /></Campo>
        <Campo etiqueta="Vencimiento" ayuda={prov ? `Vacío: ${prov.plazoPagoDias} días` : undefined}><Entrada type="date" {...set('vencimiento')} /></Campo>
        {comp.moneda !== 'ARS' && <Campo etiqueta="Cotización"><Entrada inputMode="decimal" {...set('tipoCambio')} required /></Campo>}
      </div>
      {comp.tipo !== 'FC' && <Campo etiqueta="Ajusta a la factura"><Selector {...set('aplicaA')} required><option value="">Elegí la factura</option>{facturasProv.map((x) => <option key={x.id} value={x.id}>{x.letra} {x.numero} · {fecha(x.fecha)} · {moneda(x.total, x.moneda)}</option>)}</Selector></Campo>}

      <section>
        <h3 className="mb-2 text-sm font-medium">Cuentas</h3>
        <div className="overflow-x-auto rounded-lg border border-linea">
          <table className="w-full text-sm">
            <thead className="bg-fondo text-left text-xs text-texto-suave">
              <tr><th className="px-2 py-1.5 font-normal">Cuenta</th><th className="w-28 px-2 py-1.5 font-normal">Tasa IVA</th><th className="w-32 px-2 py-1.5 text-right font-normal">Importe</th><th className="w-28 px-2 py-1.5 text-right font-normal">Importe IVA</th><th className="w-24 px-2 py-1.5 font-normal">Dpto.</th><th className="px-2 py-1.5 font-normal">Comentario</th><th className="w-8" /></tr>
            </thead>
            <tbody>
              {lineas.map((l) => (
                <tr key={l.clave} className="border-t border-linea align-top">
                  <td className="p-1"><Selector aria-label="Cuenta" value={l.cuentaId} onChange={(e) => cambiarLinea(l.clave, { cuentaId: e.target.value })}><option value="">Elegí la cuenta</option>{cuentasGasto.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.codigo}</option>)}</Selector></td>
                  <td className="p-1"><Selector aria-label="Tasa IVA" value={l.tasa} onChange={(e) => cambiarLinea(l.clave, { tasa: e.target.value }, 'tasa')}>{TASAS.map((t) => <option key={t.id} value={t.id}>{t.texto}</option>)}</Selector></td>
                  <td className="p-1"><Entrada aria-label="Importe" className="text-right tabular-nums" inputMode="decimal" value={l.importe} onChange={(e) => cambiarLinea(l.clave, { importe: e.target.value }, 'importe')} /></td>
                  <td className="p-1"><Entrada aria-label="Importe IVA" className="text-right tabular-nums" inputMode="decimal" value={l.iva} disabled={!esGravada(l.tasa) || l.tasa === '0'} onChange={(e) => cambiarLinea(l.clave, { iva: e.target.value }, 'iva')} /></td>
                  <td className="p-1"><Entrada aria-label="Departamento" value={l.departamento} onChange={(e) => cambiarLinea(l.clave, { departamento: e.target.value })} placeholder="Único" /></td>
                  <td className="p-1"><Entrada aria-label="Comentario" value={l.comentario} onChange={(e) => cambiarLinea(l.clave, { comentario: e.target.value })} /></td>
                  <td className="p-1 text-center">{lineas.length > 1 && <button type="button" aria-label="Quitar línea" className="px-1 py-1.5 text-texto-suave hover:text-negativo" onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}>×</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="mt-2 text-sm text-tinta hover:underline" onClick={agregarLinea}>Agregar línea</button>
        <p className="mt-1 text-xs text-texto-suave">Cargá el importe y el IVA sale solo, o cargá el IVA y sale el importe.</p>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium">Percepciones</h3>
        {percs.map((p) => (
          <div key={p.clave} className="mb-2 grid grid-cols-[8rem_1fr_9rem_2rem] gap-2">
            <Selector aria-label="Tipo de percepción" value={p.tipo} onChange={(e) => setPercs((ps) => ps.map((x) => (x.clave === p.clave ? { ...x, tipo: e.target.value as 'iibb' } : x)))}><option value="iibb">IIBB</option><option value="iva">IVA</option></Selector>
            {p.tipo === 'iibb' ? <Selector aria-label="Provincia" value={p.jurisdiccion} required onChange={(e) => setPercs((ps) => ps.map((x) => (x.clave === p.clave ? { ...x, jurisdiccion: e.target.value } : x)))}><option value="">Provincia</option>{JURISDICCIONES_IIBB.map(([c, t]) => <option key={c} value={c}>{t}</option>)}</Selector> : <span />}
            <Entrada aria-label="Importe de la percepción" className="text-right tabular-nums" inputMode="decimal" value={p.importe} onChange={(e) => setPercs((ps) => ps.map((x) => (x.clave === p.clave ? { ...x, importe: e.target.value } : x)))} />
            <button type="button" aria-label="Quitar percepción" className="text-texto-suave hover:text-negativo" onClick={() => setPercs((ps) => ps.filter((x) => x.clave !== p.clave))}>×</button>
          </div>
        ))}
        <button type="button" className="text-sm text-tinta hover:underline" onClick={() => setPercs((ps) => [...ps, { clave: proximaClave++, tipo: 'iibb', jurisdiccion: '902', importe: '' }])}>Agregar percepción</button>
      </section>

      <Campo etiqueta="Comentario"><Entrada {...set('detalle')} /></Campo>
      <div className="flex flex-wrap items-end justify-between gap-4 border-t border-linea pt-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-sm sm:grid-cols-5">
          <div><dt className="text-xs text-texto-suave">Neto gravado</dt><dd className="tabular-nums">{numero(neto)}</dd></div>
          <div><dt className="text-xs text-texto-suave">No gravado / exento</dt><dd className="tabular-nums">{numero(noGravado)}</dd></div>
          <div><dt className="text-xs text-texto-suave">IVA</dt><dd className="tabular-nums">{numero(iva)}</dd></div>
          <div><dt className="text-xs text-texto-suave">Percepciones</dt><dd className="tabular-nums">{numero(percepciones)}</dd></div>
          <div><dt className="text-xs text-texto-suave">Total</dt><dd className="font-semibold tabular-nums">{moneda(total, comp.moneda)}</dd></div>
        </dl>
        <Boton type="submit" ocupado={m.isPending} disabled={faltaCuenta || total <= 0}>Grabar</Boton>
      </div>
    </form>
  );
}
