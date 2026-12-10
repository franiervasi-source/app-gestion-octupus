import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boton, Campo, Encabezado, Entrada, Selector, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { fecha, numero } from '../../lib/formato';
import { type Cuenta, hoy, primerDiaDelAnio } from './Contabilidad';

interface Mayor { cuenta: Cuenta; saldoAnterior: string; saldoFinal: string; movimientos: { asientoId: string; fecha: string; numero: number; descripcion: string; detalle: string | null; debe: string; haber: string; saldo: string }[] }

export function Mayor() {
  const [params, setParams] = useSearchParams();
  const cuentaId = params.get('cuenta') ?? '';
  const [r, setR] = useState({ desde: primerDiaDelAnio(), hasta: hoy() });
  const cuentas = useQuery({ queryKey: ['conta-cuentas'], queryFn: () => api<Cuenta[]>('/contabilidad/cuentas') });
  const m = useQuery({ queryKey: ['conta-mayor', cuentaId, r], enabled: !!cuentaId, queryFn: () => api<Mayor>(`/contabilidad/mayor/${cuentaId}?desde=${r.desde}&hasta=${r.hasta}`) });
  const exportar = () =>
    m.data &&
    descargarCsv(`mayor-${m.data.cuenta.codigo}-${r.desde}-a-${r.hasta}.csv`, [
      ['Fecha', 'Asiento', 'Descripción', 'Detalle', 'Debe', 'Haber', 'Saldo'],
      ['', '', 'Saldo anterior', '', '', '', csvNumero(m.data.saldoAnterior)],
      ...m.data.movimientos.map((x) => [x.fecha, x.numero, x.descripcion, x.detalle ?? '', csvNumero(x.debe), csvNumero(x.haber), csvNumero(x.saldo)]),
    ]);
  return (
    <>
      <Encabezado titulo="Mayor" descripcion="Los movimientos de una cuenta con su saldo acumulado (positivo = deudor, negativo = acreedor)." acciones={<Boton variante="secundario" disabled={!m.data} onClick={exportar}>Descargar</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-96 max-w-full">
          <Campo etiqueta="Cuenta">
            <Selector value={cuentaId} onChange={(e) => setParams(e.target.value ? { cuenta: e.target.value } : {})}>
              <option value="">Elegí una cuenta</option>
              {cuentas.data?.filter((c) => c.imputable).map((c) => <option key={c.id} value={c.id}>{c.codigo} {c.nombre}</option>)}
            </Selector>
          </Campo>
        </div>
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        {m.data && <p className="ml-auto text-right text-sm"><span className="block text-texto-suave">Saldo anterior {numero(m.data.saldoAnterior)}</span><span className="text-xl font-semibold tabular-nums">{numero(m.data.saldoFinal)}</span></p>}
      </div>
      {cuentaId && (
        <Tabla
          filas={m.data?.movimientos ?? []}
          clave={(x) => x.asientoId + x.detalle + x.debe + x.haber}
          vacio="La cuenta no tiene movimientos en estas fechas."
          columnas={[
            { titulo: 'Fecha', celda: (x) => fecha(x.fecha) },
            { titulo: 'Asiento', numerica: true, celda: (x) => x.numero },
            { titulo: 'Descripción', celda: (x) => <>{x.descripcion}{x.detalle && x.detalle !== x.descripcion && <span className="block text-xs text-texto-suave">{x.detalle}</span>}</> },
            { titulo: 'Debe', numerica: true, celda: (x) => (Number(x.debe) ? numero(x.debe) : '') },
            { titulo: 'Haber', numerica: true, celda: (x) => (Number(x.haber) ? numero(x.haber) : '') },
            { titulo: 'Saldo', numerica: true, celda: (x) => numero(x.saldo) },
          ]}
        />
      )}
    </>
  );
}
