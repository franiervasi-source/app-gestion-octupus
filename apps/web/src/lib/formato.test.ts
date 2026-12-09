import { fecha, moneda, numero, porcentaje } from './formato';

describe('formato', () => {
  it('usa separadores argentinos', () => {
    expect(numero(1234567.8)).toBe('1.234.567,80');
    expect(moneda(1475.5, 'USD')).toBe('US$ 1.475,50');
    expect(porcentaje(0.5195, 2)).toBe('51,95 %');
  });
  it('formatea fechas sin correrlas por zona horaria', () => {
    expect(fecha('2026-12-01')).toBe('01/12/2026');
    expect(fecha(null)).toBe('');
  });
});
