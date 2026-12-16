import { NavLink, Outlet } from 'react-router-dom';
import { Aviso } from '../../componentes/ui';
import { useSesion } from '../../lib/sesion';

const PESTANAS = [
  { a: '/compras', t: 'Facturas recibidas', fin: true },
  { a: '/compras/pagos', t: 'Órdenes de pago' },
  { a: '/compras/cuenta-corriente', t: 'Cuenta corriente' },
  { a: '/compras/iva', t: 'IVA compras' },
  { a: '/compras/retenciones', t: 'Retenciones practicadas' },
  { a: '/compras/sueldos', t: 'Sueldos' },
  { a: '/compras/proveedores', t: 'Proveedores' },
  { a: '/compras/historicos', t: 'Históricos APPLYSYS' },
];

export interface Proveedor { id: string; nombre: string; razonSocial: string | null; identificacionFiscal: string | null; condicionIva: string | null; cuentaGastoId: string | null; email: string | null; cbu: string | null; plazoPagoDias: number; sujetoRetencion: boolean; regimenGanancias: number | null; inscriptoGanancias: boolean; exclusionGananciasHasta: string | null; retencionMotivo: string | null; retencionDefinidaEl: string | null; retencionDefinidaPorNombre: string | null; sueldos: boolean; notas: string | null; activo: boolean }

export function Compras() {
  const { sociedad } = useSesion();
  return (
    <>
      <nav aria-label="Secciones de compras" className="-mx-5 mb-6 overflow-x-auto border-b border-linea px-5 lg:-mx-8 lg:px-8">
        <ul className="flex gap-1 whitespace-nowrap text-sm">
          {PESTANAS.map((p) => (
            <li key={p.a}><NavLink end={p.fin} to={p.a} className={({ isActive }) => `-mb-px inline-block border-b-2 px-3 py-2.5 ${isActive ? 'border-tinta font-medium text-tinta' : 'border-transparent text-texto-suave hover:text-texto'}`}>{p.t}</NavLink></li>
          ))}
        </ul>
      </nav>
      {sociedad ? <Outlet /> : <Aviso tipo="info">Las compras son de cada sociedad. Elegí una en el selector de arriba a la derecha.</Aviso>}
    </>
  );
}

export interface RegimenGanancias { id: string; codigo: number; concepto: string; alicuotaInscripto: string | null; escala: string | null; alicuotaNoInscripto: string; minimoNoSujeto: string; vigenteDesde: string; verificado: boolean }
