import { describe, expect, it } from 'vitest';
import { etiquetaMes, leerGantt, cantidadDeCuotas, ivaDe } from './ventas';

describe('lectura del Gantt de contratos', () => {
  it('encuentra los encabezados aunque haya filas vacías arriba y lee fechas y montos', () => {
    const filas = [
      [null, null, null],
      [null, 'País', 'Cliente', 'Detalle Fc.', 'Periodo facturado', 'Monto', 'IVA', 'Total', 'Fc'],
      [null, 'AR', 'Alimentos  Fransro', 'Consultoría', new Date('2026-06-01T00:00:00Z'), 8505, 1786.05, 10291.05, null],
      [null, 'MX', 'Banregio', null, 46357, 21000, null, 21000],
      [null, 'AR', '', 'x', new Date('2026-06-01T00:00:00Z'), 1, 1, 2],
    ];
    const r = leerGantt(filas);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ pais: 'AR', cliente: 'Alimentos  Fransro', servicio: 'Consultoría', periodo: '2026-06-01', neto: 8505, iva: 1786.05, total: 10291.05 });
    expect(r[1]).toMatchObject({ pais: 'MX', servicio: null, periodo: '2026-12-01', total: 21000 });
  });
  it('sin encabezados no devuelve nada', () => {
    expect(leerGantt([['a', 'b']])).toEqual([]);
  });
  it('etiqueta de mes', () => {
    expect(etiquetaMes('2027-03-01')).toBe('mar-27');
  });
});

describe('contratos armados en la app', () => {
  it('cuenta las cuotas según la frecuencia', () => {
    expect(cantidadDeCuotas('2027-01', '2027-12', 1)).toBe(12);
    expect(cantidadDeCuotas('2026-11', '2027-12', 3)).toBe(5);
    expect(cantidadDeCuotas('2027-05', '2027-01', 1)).toBe(0);
  });
  it('calcula IVA por alícuota', () => {
    expect(ivaDe(1000, 21)).toEqual({ iva: 210, total: 1210 });
    expect(ivaDe(1000, 10.5)).toEqual({ iva: 105, total: 1105 });
  });
});
