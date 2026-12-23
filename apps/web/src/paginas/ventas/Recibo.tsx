import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Aviso, Boton } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';

interface DatosRecibo {
  sociedad: { razonSocial: string; cuit: string | null; domicilio: string | null; ingresosBrutos: string | null };
  cliente: { nombre: string; razonSocial: string | null; cuit: string | null };
  numero: string | null;
  fecha: string;
  anulado: boolean;
  observaciones: string | null;
  aplicaciones: { tipo: string; letra: string; numero: string; fecha: string; vencimiento: string | null; fce: boolean; importe: string }[];
  medios: { forma: string; cuenta: string | null; importe: string; numeroCheque?: string | null; fechaPago?: string | null; banco?: string | null; librador?: string | null; cuitLibrador?: string | null }[];
  recibido: string;
  retenciones: { iva: string; ganancias: string; suss: string; iibb: string };
  total: string;
}

const TIPO: Record<string, string> = { FC: 'Factura', ND: 'Nota de débito', NC: 'Nota de crédito' };

/** Recibo para imprimir o guardar en PDF (Imprimir › Guardar como PDF), con lo mismo que el de APPLYSYS. */
export function Recibo() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['ventas-recibo', id], queryFn: () => api<DatosRecibo>(`/ventas/cobros/${id}/recibo`) });
  if (q.isError) return <div className="p-8"><Aviso tipo="error">No se pudo abrir el recibo.</Aviso></div>;
  const r = q.data;
  if (!r) return <p className="p-8 text-sm text-texto-suave">Cargando…</p>;
  const ret = r.retenciones;
  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-sm text-black print:max-w-none print:p-0">
      <div className="mb-6 flex justify-end gap-2 print:hidden">
        <Boton variante="secundario" onClick={() => window.close()}>Cerrar</Boton>
        <Boton onClick={() => window.print()}>Imprimir o guardar en PDF</Boton>
      </div>
      {r.anulado && <p className="mb-4 rounded border border-black p-2 text-center font-semibold">RECIBO ANULADO</p>}
      <header className="flex justify-between border-b border-black pb-4">
        <div>
          <p className="text-lg font-semibold">{r.sociedad.razonSocial}</p>
          {r.sociedad.domicilio && <p>{r.sociedad.domicilio}</p>}
          <p>CUIT {r.sociedad.cuit}</p>
          {r.sociedad.ingresosBrutos && <p>Ingresos Brutos {r.sociedad.ingresosBrutos}</p>}
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold">Recibo</p>
          <p>N.º {r.numero}</p>
          <p>Fecha {fecha(r.fecha)}</p>
        </div>
      </header>
      <section className="border-b border-black py-3">
        <p><span className="font-semibold">Recibimos de:</span> {r.cliente.razonSocial ?? r.cliente.nombre}{r.cliente.cuit && <> · CUIT {r.cliente.cuit}</>}</p>
      </section>
      <section className="py-3">
        <h2 className="mb-1 font-semibold">En pago de</h2>
        <table className="w-full">
          <thead><tr className="border-b border-black text-left"><th className="py-1">Comprobante</th><th>Fecha</th><th>Vencimiento</th><th className="text-right">Importe $</th></tr></thead>
          <tbody>
            {r.aplicaciones.map((a, i) => (
              <tr key={i} className="border-b border-gray-300"><td className="py-1">{TIPO[a.tipo] ?? a.tipo}{a.fce ? ' de Crédito Electrónica' : ''} {a.letra} {a.numero}</td><td>{fecha(a.fecha)}</td><td>{a.vencimiento ? fecha(a.vencimiento) : ''}</td><td className="text-right tabular-nums">{numero(a.importe)}</td></tr>
            ))}
            {!r.aplicaciones.length && <tr><td colSpan={4} className="py-1">A cuenta</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="py-3">
        <h2 className="mb-1 font-semibold">Forma de pago</h2>
        <table className="w-full">
          <thead><tr className="border-b border-black text-left"><th className="py-1">Forma</th><th>Detalle</th><th className="text-right">Importe $</th></tr></thead>
          <tbody>
            {r.medios.map((m, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-1">{m.forma}</td>
                <td>{m.numeroCheque ? <>N.º {m.numeroCheque} · pago {m.fechaPago ? fecha(m.fechaPago) : ''}{m.banco && <> · {m.banco}</>}{m.librador && <> · librador {m.librador}</>}{m.cuitLibrador && <> ({m.cuitLibrador})</>}</> : m.cuenta}</td>
                <td className="text-right tabular-nums">{numero(m.importe)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <table className="mt-2 w-full border border-black text-center">
        <thead><tr className="border-b border-black"><th className="py-1">Subtotal</th><th>Ret. IVA</th><th>Ret. Ingr. Br.</th><th>Ret. Ganancias</th><th>Ret. SUSS</th><th>Total</th></tr></thead>
        <tbody><tr className="tabular-nums"><td className="py-1">{numero(r.recibido)}</td><td>{numero(ret.iva)}</td><td>{numero(ret.iibb)}</td><td>{numero(ret.ganancias)}</td><td>{numero(ret.suss)}</td><td className="font-semibold">{numero(r.total)}</td></tr></tbody>
      </table>
      {r.observaciones && <p className="mt-4">{r.observaciones}</p>}
      <div className="mt-16 flex justify-end"><p className="w-56 border-t border-black pt-1 text-center">Firma y aclaración</p></div>
    </div>
  );
}
