import { describe, expect, it } from 'vitest';
import { ALICUOTAS_IVA, ivaDe, periodosDeContrato, cobranzaProyectada, importeAlCobrar, pendienteEnMoneda, type ComprobanteVenta, estadoCuota, facturasConSaldo, sumarDias, totalCancelado } from './ventas';

const fc = (id: string, totalLocal: number, extra: Partial<ComprobanteVenta> = {}): ComprobanteVenta => ({ id, tipo: 'FC', fecha: '2027-01-05', vencimiento: '2027-02-04', moneda: 'USD', totalMoneda: totalLocal / 1500, totalLocal, aplicaA: null, anulado: false, ...extra });
const HOY = '2027-01-20';

describe('facturas y saldos', () => {
  it('factura sin cobro antes del vencimiento: a cobrar', () => {
    const [f] = facturasConSaldo([fc('f1', 150000)], [], HOY);
    expect(f.estado).toBe('a_cobrar');
    expect(f.saldo.toNumber()).toBe(150000);
  });
  it('factura sin cobro después del vencimiento: vencida', () => {
    expect(facturasConSaldo([fc('f1', 150000)], [], '2027-03-01')[0].estado).toBe('vencida');
  });
  it('cobro con retenciones que cancela la factura: cobrada', () => {
    const cancelado = totalCancelado(140000, { iva: 5000, ganancias: 3000, suss: 1000, iibb: 1000 });
    const [f] = facturasConSaldo([fc('f1', 150000)], [{ comprobanteId: 'f1', importe: cancelado, fecha: '2027-01-15' }], HOY);
    expect(f.estado).toBe('saldada');
    expect(f.fechaCobro).toBe('2027-01-15');
  });
  it('cobró más pesos porque subió el dólar: falta la ND por diferencia de cambio', () => {
    const [f] = facturasConSaldo([fc('f1', 150000)], [{ comprobanteId: 'f1', importe: 153000, fecha: '2027-01-15' }], HOY);
    expect(f.estado).toBe('falta_nd');
    expect(f.saldo.toNumber()).toBe(-3000);
  });
  it('con la ND emitida y cobrada queda saldada', () => {
    const nd = fc('nd1', 3000, { tipo: 'ND', aplicaA: 'f1' });
    const [f] = facturasConSaldo([fc('f1', 150000), nd], [{ comprobanteId: 'f1', importe: 153000, fecha: '2027-01-15' }], HOY);
    expect(f.estado).toBe('saldada');
    expect(f.totalAjustado.toNumber()).toBe(153000);
  });
  it('una NC baja lo que se debe; los cobros aplicados a la ND cuentan para su factura', () => {
    const nc = fc('nc1', 10000, { tipo: 'NC', aplicaA: 'f1' });
    const nd = fc('nd1', 2000, { tipo: 'ND', aplicaA: 'f1' });
    const [f] = facturasConSaldo([fc('f1', 150000), nc, nd], [{ comprobanteId: 'f1', importe: 140000, fecha: '2027-01-15' }, { comprobanteId: 'nd1', importe: 2000, fecha: '2027-01-16' }], HOY);
    expect(f.saldo.toNumber()).toBe(0);
    expect(f.estado).toBe('saldada');
  });
  it('cobro parcial', () => {
    expect(facturasConSaldo([fc('f1', 150000)], [{ comprobanteId: 'f1', importe: 50000, fecha: '2027-01-15' }], HOY)[0].estado).toBe('saldo_pendiente');
  });
  it('anulada no tiene saldo', () => {
    const [f] = facturasConSaldo([fc('f1', 150000, { anulado: true })], [], HOY);
    expect(f.estado).toBe('anulada');
    expect(f.saldo.toNumber()).toBe(0);
  });
});

describe('estado de una cuota del Gantt', () => {
  const cuota = (periodo: string, total: number | null = 1000) => ({ periodo, total });
  it('sin factura: pendiente de facturar si el mes ya llegó, por facturar si es futuro', () => {
    expect(estadoCuota(cuota('2027-01-01'), [], HOY)).toBe('a_facturar');
    expect(estadoCuota(cuota('2026-12-01'), [], HOY)).toBe('a_facturar');
    expect(estadoCuota(cuota('2027-02-01'), [], HOY)).toBe('futura');
    expect(estadoCuota(cuota('2027-02-01', null), [], HOY)).toBe('sin_monto');
  });
  it('con factura toma el estado de la factura', () => {
    const [aCobrar] = facturasConSaldo([fc('f1', 1500)], [], HOY);
    const [vencida] = facturasConSaldo([fc('f2', 1500)], [], '2027-03-01');
    const [cobrada] = facturasConSaldo([fc('f3', 1500)], [{ comprobanteId: 'f3', importe: 1500, fecha: HOY }], HOY);
    const [anulada] = facturasConSaldo([fc('f4', 1500, { anulado: true })], [], HOY);
    expect(estadoCuota(cuota('2027-01-01'), [aCobrar], HOY)).toBe('a_cobrar');
    expect(estadoCuota(cuota('2027-01-01'), [vencida], HOY)).toBe('vencida');
    expect(estadoCuota(cuota('2027-01-01'), [cobrada], HOY)).toBe('cobrada');
    expect(estadoCuota(cuota('2027-01-01'), [anulada], HOY)).toBe('a_facturar');
  });
});

describe('cobranza proyectada', () => {
  it('suma facturas con saldo (proporcional, en su moneda) y cuotas sin facturar con el plazo de pago', () => {
    const fs = facturasConSaldo([fc('f1', 150000, { totalMoneda: 100 })], [{ comprobanteId: 'f1', importe: 75000, fecha: HOY }], HOY).map((f) => ({ ...f, clienteId: 'c1', plazoDias: 30 }));
    const r = cobranzaProyectada(fs, [{ id: 'q1', clienteId: 'c1', periodo: '2027-02-01', moneda: 'USD', total: 1000, plazoDias: 45 }], HOY);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ origen: 'factura', fechaEsperada: '2027-02-04', atrasado: false });
    expect(r[0].importe.toNumber()).toBe(50);
    expect(r[1]).toMatchObject({ origen: 'cuota', fechaEsperada: '2027-03-18' });
  });
  it('sumarDias cruza meses y años', () => {
    expect(sumarDias('2026-12-20', 15)).toBe('2027-01-04');
  });
});

describe('cobro de facturas en dólares', () => {
  it('lo pendiente en dólares sigue al saldo y se cobra al TC del día anterior al pago', () => {
    const [f] = facturasConSaldo([fc('f1', 150000, { totalMoneda: 100 })], [{ comprobanteId: 'f1', importe: 75000, fecha: HOY }], HOY);
    expect(pendienteEnMoneda(f).toNumber()).toBe(50);
    expect(importeAlCobrar(pendienteEnMoneda(f), 1520.5).toNumber()).toBe(76025);
    const [saldada] = facturasConSaldo([fc('f2', 150000)], [{ comprobanteId: 'f2', importe: 150000, fecha: HOY }], HOY);
    expect(pendienteEnMoneda(saldada).toNumber()).toBe(0);
  });
});

describe('contratos armados en la app', () => {
  it('genera los meses según la frecuencia', () => {
    expect(periodosDeContrato('2027-01', '2027-03')).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
    expect(periodosDeContrato('2026-11', '2027-12', 3)).toEqual(['2026-11-01', '2027-02-01', '2027-05-01', '2027-08-01', '2027-11-01']);
    expect(periodosDeContrato('2027-06', '2027-06')).toEqual(['2027-06-01']);
    expect(periodosDeContrato('2027-01', '2028-12', 12)).toHaveLength(2);
  });
  it('rechaza rangos inválidos', () => {
    expect(() => periodosDeContrato('2027-05', '2027-01')).toThrow(/anterior/);
    expect(() => periodosDeContrato('2027-1', '2027-03')).toThrow(/AAAA-MM/);
    expect(() => periodosDeContrato('2020-01', '2031-02')).toThrow(/10 años/);
  });
  it('calcula IVA y total por alícuota', () => {
    expect(ivaDe(1000, 21)).toMatchObject({ iva: expect.anything() });
    expect(ivaDe(1000, 21).iva.toNumber()).toBe(210);
    expect(ivaDe(1000, 10.5).total.toNumber()).toBe(1105);
    expect(ivaDe(333.33, 27).iva.toNumber()).toBe(90);
    expect(ALICUOTAS_IVA).toContain(2.5);
  });
});
