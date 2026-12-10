import { describe, expect, it } from 'vitest';
import { leerHojaPayroll, periodoDeHoja } from './rrhh';

describe('lectura del payroll', () => {
  it('reconoce el mes de cada hoja y descarta vacaciones y SAC', () => {
    expect(periodoDeHoja('NOVIEMBRE 2026')).toBe('2026-11');
    expect(periodoDeHoja('JULIO 2026 mes')).toBe('2026-07');
    expect(periodoDeHoja('ABRIL 2026 ')).toBe('2026-04');
    expect(periodoDeHoja('AGOSTO 2026 VAC')).toBeNull();
    expect(periodoDeHoja('DICIEMBRE 2025 SAC')).toBeNull();
    expect(periodoDeHoja('JUNIO 2026 sac')).toBeNull();
  });
  it('lee nombre, ingreso y bruto hasta la fila TOTAL', () => {
    const r = leerHojaPayroll('2026-11', [
      ['ANALISIS DE PAYROLL & TAXES'],
      [null, null, null, 'Payroll Noviembre 2026'],
      [null, 'Nombre y Apellido', 'Fecha Ingreso', 'Sueldo Bruto Recibo', 'Dto VAC'],
      [null, 'HISAS  CHRISTIAN', new Date('2021-09-01T00:00:00Z'), 7280280, null],
      [null, 'MAIDANA LUCIANO', new Date('2025-03-21T00:00:00Z'), 2780433.579, -556086.7],
      [null, 'SIN SUELDO', new Date('2025-03-21T00:00:00Z'), null],
      [null, 'TOTAL', null, 75934094.8],
      [null, 'DESPUES DEL TOTAL', new Date('2025-03-21T00:00:00Z'), 1],
    ]);
    expect(r).toEqual([
      { nombre: 'HISAS CHRISTIAN', fechaIngreso: '2021-09-01', periodo: '2026-11', bruto: 7280280 },
      { nombre: 'MAIDANA LUCIANO', fechaIngreso: '2025-03-21', periodo: '2026-11', bruto: 2780433.58 },
      { nombre: 'SIN SUELDO', fechaIngreso: '2025-03-21', periodo: '2026-11', bruto: null },
    ]);
  });
});
