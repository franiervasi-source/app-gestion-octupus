import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { agruparDiario, aplicarPorAntiguedad, historicosDelDiario, type LineaDiarioApplysys, numeroComprobante } from './historico-applysys';

// Líneas reales del libro diario de APPLYSYS (11/12 al 16/12/2026)
const l = (fecha: string, asiento: number, cuentaCodigo: string, debe: number, haber: number, tipo: string, concepto: string, comprobante: string, numero: string | null, razonSocial: string): LineaDiarioApplysys => ({ fecha, asiento, cuentaCodigo, debe, haber, tipo, concepto, comprobante, numero, razonSocial });
const diario: LineaDiarioApplysys[] = [
  l('2026-12-11', 2, '21111', 0, 95135.44, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-11', 2, '11411', 13399.1, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-11', 2, '11413', 500, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-11', 2, '11535', 568, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-11', 2, '51612', 46942.15, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-11', 2, '51613', 33726.19, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-12-14', 1, '1131', 8286462.36, 0, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000266', 'AMX (CLARO)PQ'),
  l('2026-12-14', 1, '21711', 0, 1438146.36, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000266', 'AMX (CLARO)PQ'),
  l('2026-12-14', 1, '411', 0, 5519052, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000266', 'AMX (CLARO)PQ'),
  l('2026-12-14', 1, '411', 0, 1329264, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000266', 'AMX (CLARO)PQ'),
  l('2026-12-14', 4, '1131', 0, 1920633, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163410', 'EDENOR'),
  l('2026-12-14', 4, '11412', 266666.4, 0, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163410', 'EDENOR'),
  l('2026-12-14', 4, '11512', 30402.6, 0, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163410', 'EDENOR'),
  l('2026-12-14', 4, '11541', 15873, 0, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163410', 'EDENOR'),
  l('2026-12-14', 4, '1120', 1607691, 0, 'Cobranzas', 'Recibo de Cliente', 'Trans.Bancaria', null, 'EDENOR'),
  l('2026-12-15', 1, '1131', 0, 8286462.36, 'Ventas', 'Factura A Credito', 'N/C Credito A', '700000030', 'AMX (CLARO)PQ'),
  l('2026-12-15', 1, '21711', 1438146.36, 0, 'Ventas', 'Factura A Credito', 'N/C Credito A', '700000030', 'AMX (CLARO)PQ'),
  l('2026-12-15', 1, '411', 6848316, 0, 'Ventas', 'Factura A Credito', 'N/C Credito A', '700000030', 'AMX (CLARO)PQ'),
  l('2026-12-16', 1, '21712', 3707475.58, 0, 'Contable', 'Orden de Pago a Proveedor', 'Orden de Pago', '400020901', 'AFIP SALDO DDJJ IVA PQ'),
  l('2026-12-16', 1, '1122', 0, 3707475.58, 'Contable', 'Orden de Pago a Proveedor', 'Trans.Bancaria', null, 'AFIP SALDO DDJJ IVA PQ'),
  l('2026-12-16', 2, '21611', 0, 32505603, 'Compras', 'Billing Report', 'Billing Report', '200122026', 'SUELDOSPQ'),
  l('2026-12-16', 2, '5111', 32505603, 0, 'Compras', 'Billing Report', 'Billing Report', '200122026', 'SUELDOSPQ'),
];

describe('copia de 2026 desde APPLYSYS', () => {
  it('arma un asiento balanceado por comprobante', () => {
    const g = agruparDiario(diario);
    expect(g).toHaveLength(6);
    for (const a of g) expect(a.lineas.reduce((x, y) => x + Number(y.debe) - Number(y.haber), 0)).toBeCloseTo(0, 2);
  });

  it('separa el número de APPLYSYS en punto de venta y número', () => {
    expect(numeroComprobante('700000266')).toBe('0007-00000266');
    expect(numeroComprobante('100100000109')).toBe('1001-00000109');
    expect(numeroComprobante(null)).toBe('');
  });

  it('arma facturas, notas de crédito y recibos de ventas con los importes de APPLYSYS', () => {
    const h = historicosDelDiario(agruparDiario(diario));
    expect(h.ventas.map((v) => [v.tipo, v.letra, v.numero, v.neto.toFixed(2), v.iva.toFixed(2), v.total.toFixed(2)])).toEqual([
      ['FC', 'A', '0007-00000266', '6848316.00', '1438146.36', '8286462.36'],
      ['NC', 'A', '0007-00000030', '6848316.00', '1438146.36', '8286462.36'],
    ]);
    expect(h.cobros[0]).toMatchObject({ razonSocial: 'EDENOR', numero: 'RC-163410' });
    expect([h.cobros[0].recibido.toFixed(2), h.cobros[0].retIva.toFixed(2), h.cobros[0].retGanancias.toFixed(2), h.cobros[0].retSuss.toFixed(2), h.cobros[0].total.toFixed(2)]).toEqual(['1607691.00', '266666.40', '30402.60', '15873.00', '1920633.00']);
  });

  it('arma compras con su IVA, percepciones y cuentas de gasto, y órdenes de pago (también de sueldos y AFIP)', () => {
    const h = historicosDelDiario(agruparDiario(diario));
    const dalia = h.compras.find((c) => c.razonSocial.startsWith('DALIA'))!;
    expect([dalia.tipo, dalia.letra, dalia.numero, dalia.neto.toFixed(2), dalia.iva.toFixed(2), dalia.percepcionIva.toFixed(2), dalia.percepcionIibb.toFixed(2), dalia.total.toFixed(2)]).toEqual(['FC', 'A', '0002-00004152', '80668.34', '13399.10', '500.00', '568.00', '95135.44']);
    expect(dalia.gastos.map((g) => [g.cuentaCodigo, g.importe.toFixed(2)])).toEqual([['51612', '46942.15'], ['51613', '33726.19']]);
    expect(h.compras.find((c) => c.razonSocial === 'SUELDOSPQ')).toMatchObject({ tipo: 'FC', numero: '0002-00122026' });
    expect(h.pagos).toHaveLength(1);
    expect([h.pagos[0].razonSocial, h.pagos[0].numero, h.pagos[0].total.toFixed(2)]).toEqual(['AFIP SALDO DDJJ IVA PQ', 'OP-400020901', '3707475.58']);
  });

  it('aplica cobros a las facturas más viejas, después de descontar las notas de crédito', () => {
    const r = aplicarPorAntiguedad(
      [
        { fecha: '2026-01-10', total: 100, signo: 1 },
        { fecha: '2026-02-10', total: 50, signo: 1 },
        { fecha: '2026-02-15', total: 30, signo: -1 },
      ],
      [{ fecha: '2026-03-01', total: 100 }],
    );
    expect(r.map((x) => [x.documento, x.importe.toNumber()])).toEqual([[0, 70], [1, 30]]);
    expect(new Decimal(r.reduce((a, x) => a + x.importe.toNumber(), 0)).toNumber()).toBe(100);
  });

  it('sueldos, cargas sociales y retenciones de Ganancias: proveedores con su propia cuenta, como en APPLYSYS', () => {
    const A = 'AFIP RET GCIAS PQ';
    const diario = [
      // Factura de AFIP que pasa las retenciones practicadas: debita y acredita 21713; la factura es lo acreditado
      l('2026-07-21', 9, '21713', 0, 69171.95, 'Compras', 'Factura C', 'Factura Cpra. C', '121072026', A),
      l('2026-07-21', 9, '21713', 69171.95, 0, 'Compras', 'Factura C', 'Factura Cpra. C', '121072026', A),
      // Factura de retenciones sobre sueldos
      l('2026-07-07', 11, '5111', 221862.59, 0, 'Compras', 'Factura C', 'Factura Cpra. C', '107072026', A),
      l('2026-07-07', 11, '21713', 0, 221862.59, 'Compras', 'Factura C', 'Factura Cpra. C', '107072026', A),
      // Pago
      l('2026-08-10', 3, '21713', 221862.59, 0, 'Pagos', 'Orden de Pago a Proveedor', 'Orden de Pago', '400020500', A),
      l('2026-08-10', 3, '1120', 0, 221862.59, 'Pagos', 'Orden de Pago a Proveedor', 'Trans.Bancaria', null, A),
      // Sueldos: Billing Report y su pago
      l('2026-11-30', 2, '5111', 32505603, 0, 'Compras', 'Billing Report', 'Billing Report', '200112026', 'SUELDOSPQ'),
      l('2026-11-30', 2, '21611', 0, 32505603, 'Compras', 'Billing Report', 'Billing Report', '200112026', 'SUELDOSPQ'),
      // Una retención de una orden de pago a otro proveedor sigue siendo retención, no deuda con AFIP
      l('2026-12-10', 3, '21111', 1940427.82, 0, 'Pagos', 'Orden de Pago a Proveedor', 'Orden de Pago', '400020930', 'MEDICUS SOCIEDAD ANONIMA'),
      l('2026-12-10', 3, '21713', 0, 36897.89, 'Pagos', 'Orden de Pago a Proveedor', 'Orden de Pago', '400020930', 'MEDICUS SOCIEDAD ANONIMA'),
      l('2026-12-10', 3, '1120', 0, 1903529.93, 'Pagos', 'Orden de Pago a Proveedor', 'Trans.Bancaria', null, 'MEDICUS SOCIEDAD ANONIMA'),
    ];
    const h = historicosDelDiario(agruparDiario(diario));
    const afip = h.compras.filter((c) => c.razonSocial === A);
    expect(afip.map((c) => [c.tipo, c.total.toFixed(2)])).toEqual([['FC', '221862.59'], ['FC', '69171.95']]);
    expect(afip[1].gastos.map((g) => [g.cuentaCodigo, g.importe.toFixed(2)])).toEqual([['21713', '69171.95']]);
    expect(h.pagos.filter((p) => p.razonSocial === A).map((p) => p.total.toFixed(2))).toEqual(['221862.59']);
    expect(h.compras.find((c) => c.razonSocial === 'SUELDOSPQ')?.total.toFixed(2)).toBe('32505603.00');
    expect(h.pagos.find((p) => p.razonSocial.startsWith('MEDICUS'))).toMatchObject({ retenciones: expect.anything() });
    expect(h.pagos.find((p) => p.razonSocial.startsWith('MEDICUS'))!.retenciones.toFixed(2)).toBe('36897.89');
    // De dónde salió la plata: el banco, como la transferencia de APPLYSYS
    expect(h.pagos.find((p) => p.razonSocial.startsWith('MEDICUS'))!.medios.map((m) => [m.cuentaCodigo, m.forma, m.importe.toFixed(2)])).toEqual([['1120', 'transferencia', '1903529.93']]);
  });
});
