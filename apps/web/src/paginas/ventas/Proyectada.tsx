import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Encabezado, Insignia, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { fecha, numero } from '../../lib/formato';
import { etiquetaMes } from '../../lib/ventas';

interface Item { origen: 'factura' | 'cuota'; referencia: string; cliente: string; descripcion: string; moneda: string; importe: string; fechaEsperada: string; atrasado: boolean }

export function Proyectada() {
  const q = useQuery({ queryKey: ['ventas-proyectada'], queryFn: () => api<Item[]>('/ventas/cobranza-proyectada') });
  const porMes = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    for (const i of q.data ?? []) {
      const k = i.atrasado ? 'atrasado' : i.fechaEsperada.slice(0, 7);
      const o = m.get(k) ?? {};
      o[i.moneda] = (o[i.moneda] ?? 0) + Number(i.importe);
      m.set(k, o);
    }
    return [...m.entries()].sort((a, b) => (a[0] === 'atrasado' ? -1 : b[0] === 'atrasado' ? 1 : a[0].localeCompare(b[0])));
  }, [q.data]);
  return (
    <>
      <Encabezado titulo="Cobranza proyectada" descripcion="Cuándo debería entrar la plata: facturas con saldo a su vencimiento y cuotas todavía sin facturar al inicio del período más el plazo de pago de cada cliente." />
      <div className="mb-6 flex gap-3 overflow-x-auto pb-1">
        {porMes.slice(0, 13).map(([k, v]) => (
          <div key={k} className={`min-w-[8.5rem] rounded-lg border px-3 py-2.5 ${k === 'atrasado' ? 'border-negativo/40 bg-negativo-fondo' : 'border-linea bg-white'}`}>
            <span className="block text-xs text-texto-suave">{k === 'atrasado' ? 'Atrasado' : etiquetaMes(`${k}-01`)}</span>
            {Object.entries(v).map(([mon, imp]) => <span key={mon} className="block font-semibold tabular-nums">{mon} {numero(imp, 0)}</span>)}
          </div>
        ))}
      </div>
      <Tabla
        filas={q.data ?? []}
        clave={(i) => i.origen + i.referencia}
        vacio="No hay nada pendiente de cobro."
        columnas={[
          { titulo: 'Fecha esperada', celda: (i) => <>{fecha(i.fechaEsperada)}{i.atrasado && <span className="ml-2"><Insignia tono="negativo">Atrasado</Insignia></span>}</> },
          { titulo: 'Cliente', celda: (i) => i.cliente },
          { titulo: 'Concepto', celda: (i) => i.descripcion },
          { titulo: 'Importe', numerica: true, celda: (i) => `${i.moneda} ${numero(i.importe)}` },
        ]}
      />
    </>
  );
}
