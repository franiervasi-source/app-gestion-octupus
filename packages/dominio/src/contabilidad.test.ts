import { describe, expect, it } from 'vitest';
import { asientoDeCobro, asientoDeComprobante, asientoDeFacturaCompra, asientoDePago, contraasiento, type MapaCuentas, saldoNatural, sumasYSaldos, totales, validarAsiento } from './contabilidad';

const M: MapaCuentas = { deudores_ventas: 'DEU', ventas: 'VTA', ventas_exterior: 'VTAE', iva_debito: 'IVA', dif_cambio_positiva: 'DIF', banco: 'BCO', ret_iva: 'RIVA', ret_ganancias: 'RGAN', ret_suss: 'RSUSS', ret_iibb: 'RIIBB', proveedores: 'PROV', iva_credito: 'IVACF', percepcion_iva: 'PIVA', percepcion_iibb: 'PIIBB', retenciones_a_depositar: 'SICORE' };

describe('validación de asientos', () => {
  it('acepta un asiento balanceado', () => {
    expect(validarAsiento([{ cuentaId: 'a', debe: 100, haber: 0 }, { cuentaId: 'b', debe: 0, haber: 100 }])).toEqual([]);
  });
  it('rechaza desbalanceado, una sola línea, debe y haber juntos, ceros y negativos', () => {
    expect(validarAsiento([{ cuentaId: 'a', debe: 100, haber: 0 }, { cuentaId: 'b', debe: 0, haber: 99 }]).join()).toContain('no es igual');
    expect(validarAsiento([{ cuentaId: 'a', debe: 0, haber: 0 }]).length).toBeGreaterThan(1);
    expect(validarAsiento([{ cuentaId: 'a', debe: 10, haber: 10 }, { cuentaId: 'b', debe: 0, haber: 0 }]).join()).toContain('no a los dos');
    expect(validarAsiento([{ cuentaId: 'a', debe: -5, haber: 0 }, { cuentaId: 'b', debe: 0, haber: -5 }]).join()).toContain('negativos');
    expect(validarAsiento([{ cuentaId: 'a', debe: 0.001, haber: 0 }, { cuentaId: 'b', debe: 0, haber: 0.001 }]).join()).toContain('dos decimales');
  });
  it('el contraasiento invierte debe y haber', () => {
    expect(contraasiento([{ cuentaId: 'a', debe: 5, haber: 0 }])[0]).toMatchObject({ debe: 0, haber: 5 });
  });
});

describe('asientos automáticos', () => {
  it('factura en dólares: deudores al total en pesos; IVA al tipo de cambio; ventas absorbe el redondeo', () => {
    const l = asientoDeComprobante({ tipo: 'FC', letra: 'A', tipoCambio: 1500.5, neto: 100.01, iva: 21, totalLocal: '181581.51', numero: '0007-1', cliente: 'Edenor' }, M);
    expect(validarAsiento(l)).toEqual([]);
    expect(l.find((x) => x.cuentaId === 'DEU')!.debe).toBe('181581.51');
    expect(l.find((x) => x.cuentaId === 'IVA')!.haber).toBe('31510.50');
    expect(l.find((x) => x.cuentaId === 'VTA')!.haber).toBe('150071.01');
  });
  it('factura E de exportación va a ventas al exterior y sin IVA', () => {
    const l = asientoDeComprobante({ tipo: 'FC', letra: 'E', tipoCambio: 1500, neto: 100, iva: 0, totalLocal: '150000.00', numero: '0008-1', cliente: 'Momentum' }, M);
    expect(l.map((x) => x.cuentaId)).toEqual(['DEU', 'VTAE']);
  });
  it('nota de débito por diferencia de cambio y nota de crédito', () => {
    const nd = asientoDeComprobante({ tipo: 'ND', letra: 'A', tipoCambio: 1, neto: 1000, iva: 210, totalLocal: '1210.00', numero: '1', cliente: 'X' }, M);
    expect(nd.find((x) => x.cuentaId === 'DIF')!.haber).toBe('1000.00');
    const nc = asientoDeComprobante({ tipo: 'NC', letra: 'A', tipoCambio: 1, neto: 1000, iva: 210, totalLocal: '1210.00', numero: '1', cliente: 'X' }, M);
    expect(nc.find((x) => x.cuentaId === 'DEU')!.haber).toBe('1210.00');
    expect(validarAsiento(nc)).toEqual([]);
  });
  it('cobro con retenciones: cada retención a su cuenta y deudores por el total', () => {
    const l = asientoDeCobro({ recibido: 190000, retIva: 5000, retGanancias: 4000, retSuss: 0, retIibb: 2000, numero: 'R-1', cliente: 'X' }, M);
    expect(l.map((x) => x.cuentaId)).toEqual(['BCO', 'RIVA', 'RGAN', 'RIIBB', 'DEU']);
    expect(totales(l).debe.toNumber()).toBe(201000);
    expect(validarAsiento(l)).toEqual([]);
  });
});

describe('saldos', () => {
  it('sumas y saldos y saldo natural', () => {
    const r = sumasYSaldos([{ cuentaId: 'a', debe: 100, haber: 0 }, { cuentaId: 'a', debe: 0, haber: 30 }, { cuentaId: 'b', debe: 0, haber: 70 }]);
    expect(r.find((x) => x.cuentaId === 'a')!.saldoDeudor.toNumber()).toBe(70);
    expect(r.find((x) => x.cuentaId === 'b')!.saldoAcreedor.toNumber()).toBe(70);
    expect(saldoNatural('pasivo', 0, 70).toNumber()).toBe(70);
    expect(saldoNatural('activo', 0, 70).toNumber()).toBe(-70);
  });
});

describe('compras', () => {
  it('factura recibida con IVA y percepciones', () => {
    const l = asientoDeFacturaCompra({ tipo: 'FC', tipoCambio: 1, iva: 2100, percepcionIva: 300, percepcionIibb: 150, totalLocal: '12550.00', numero: '0003-00001234', proveedor: 'Microsoft', cuentaGastoId: 'SIST' }, M);
    expect(validarAsiento(l)).toEqual([]);
    expect(l.map((x) => [x.cuentaId, x.debe, x.haber])).toEqual([['SIST', '10000.00', '0'], ['IVACF', '2100.00', '0'], ['PIVA', '300.00', '0'], ['PIIBB', '150.00', '0'], ['PROV', '0', '12550.00']]);
  });
  it('pago con retención de ganancias practicada', () => {
    const l = asientoDePago({ pagado: 11800, retGanancias: 750, retIva: 0, retIibb: 0, retSuss: 0, numero: 'OP-1', proveedor: 'X', cuentaBancoId: 'BBVA' }, M);
    expect(validarAsiento(l)).toEqual([]);
    expect(l.map((x) => x.cuentaId)).toEqual(['PROV', 'BBVA', 'SICORE']);
  });
  it('orden de pago con varias formas de pago: acredita cada cuenta por lo que salió de ella', () => {
    const l = asientoDePago({ pagado: 1000, retGanancias: 0, retIva: 0, retIibb: 0, retSuss: 0, numero: 'OP-2', proveedor: 'X', medios: [{ cuentaBancoId: 'BBVA', importe: 600 }, { cuentaBancoId: 'CAJA', importe: 150 }, { cuentaBancoId: 'BBVA', importe: 250 }] }, M);
    expect(validarAsiento(l)).toEqual([]);
    expect(l.map((x) => [x.cuentaId, x.haber])).toEqual([['PROV', '0'], ['BBVA', '850.00'], ['CAJA', '150.00']]);
  });
});
