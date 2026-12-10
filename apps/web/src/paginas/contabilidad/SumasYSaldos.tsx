import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso, Boton, Campo, Encabezado, Entrada, Tabla } from '../../componentes/ui';
import { api } from '../../lib/api';
import { csvNumero, descargarCsv } from '../../lib/exportar';
import { numero } from '../../lib/formato';
import { useSesion } from '../../lib/sesion';
import { hoy, primerDiaDelAnio } from './Contabilidad';

interface Fila { cuentaId: string; codigo: string; nombre: string; tipo: string; debe: string; haber: string; saldoDeudor: string; saldoAcreedor: string }

export function SumasYSaldos() {
  const { sociedad } = useSesion();
  const [r, setR] = useState({ desde: primerDiaDelAnio(), hasta: hoy() });
  const q = useQuery({ queryKey: ['conta-sys', sociedad?.id, r], queryFn: () => api<Fila[]>(`/contabilidad/sumas-y-saldos?desde=${r.desde}&hasta=${r.hasta}`) });
  const t = (k: 'debe' | 'haber' | 'saldoDeudor' | 'saldoAcreedor') => (q.data ?? []).reduce((a, f) => a + Number(f[k]), 0);
  const resultado = (q.data ?? []).filter((f) => f.tipo === 'ingreso' || f.tipo === 'egreso').reduce((a, f) => a + Number(f.haber) - Number(f.debe), 0);
  const cuadra = Math.abs(t('debe') - t('haber')) < 0.005;
  const exportar = () =>
    descargarCsv(`sumas-y-saldos-${sociedad?.codigo}-${r.desde}-a-${r.hasta}.csv`, [
      ['Código', 'Cuenta', 'Debe', 'Haber', 'Saldo deudor', 'Saldo acreedor'],
      ...(q.data ?? []).map((f) => [f.codigo, f.nombre, csvNumero(f.debe), csvNumero(f.haber), csvNumero(f.saldoDeudor), csvNumero(f.saldoAcreedor)]),
      ['', 'Totales', csvNumero(t('debe').toFixed(2)), csvNumero(t('haber').toFixed(2)), csvNumero(t('saldoDeudor').toFixed(2)), csvNumero(t('saldoAcreedor').toFixed(2))],
    ]);
  return (
    <>
      <Encabezado titulo="Balance de sumas y saldos" descripcion="Cada cuenta con movimiento, lo que sumó al debe y al haber, y su saldo. Los totales tienen que coincidir." acciones={<Boton variante="secundario" onClick={exportar} disabled={!q.data?.length}>Descargar</Boton>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo etiqueta="Desde"><Entrada type="date" value={r.desde} onChange={(e) => setR({ ...r, desde: e.target.value })} /></Campo>
        <Campo etiqueta="Hasta"><Entrada type="date" value={r.hasta} onChange={(e) => setR({ ...r, hasta: e.target.value })} /></Campo>
        <p className="ml-auto text-right text-sm"><span className="block text-texto-suave">Resultado del período</span><span className={`text-xl font-semibold tabular-nums ${resultado >= 0 ? 'text-positivo' : 'text-negativo'}`}>$ {numero(resultado)}</span></p>
      </div>
      {q.data && q.data.length > 0 && !cuadra && <div className="mb-4"><Aviso tipo="error">Los totales no coinciden. Avisá a sistemas: no debería pasar.</Aviso></div>}
      <Tabla
        filas={[...(q.data ?? []), ...(q.data?.length ? [{ cuentaId: 'total', codigo: '', nombre: 'Totales', tipo: '', debe: String(t('debe')), haber: String(t('haber')), saldoDeudor: String(t('saldoDeudor')), saldoAcreedor: String(t('saldoAcreedor')) }] : [])]}
        clave={(f) => f.cuentaId}
        vacio="No hay movimientos en estas fechas."
        columnas={[
          { titulo: 'Cuenta', celda: (f) => (f.cuentaId === 'total' ? <span className="font-semibold">Totales</span> : <Link to={`/contabilidad/mayor?cuenta=${f.cuentaId}`} className="hover:text-tinta hover:underline"><span className="tabular-nums text-texto-suave">{f.codigo}</span> {f.nombre}</Link>) },
          { titulo: 'Debe', numerica: true, celda: (f) => numero(f.debe) },
          { titulo: 'Haber', numerica: true, celda: (f) => numero(f.haber) },
          { titulo: 'Saldo deudor', numerica: true, celda: (f) => (Number(f.saldoDeudor) ? numero(f.saldoDeudor) : '') },
          { titulo: 'Saldo acreedor', numerica: true, celda: (f) => (Number(f.saldoAcreedor) ? numero(f.saldoAcreedor) : '') },
        ]}
      />
    </>
  );
}
