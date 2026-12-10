import { describe, expect, it } from 'vitest';
import { antiguedadAnios, cuilValido, diasCorridos, diasEnPeriodo, diasVacaciones, saldoVacaciones, sueldoVigente, vigenciasDeSueldo } from './rrhh';

describe('vacaciones (LCT art. 150 y 153)', () => {
  it('días según antigüedad al 31 de diciembre', () => {
    expect(diasVacaciones('2023-12-01', 2026)).toBe(14); // 3 años
    expect(diasVacaciones('2021-09-01', 2026)).toBe(21); // 5 años y 4 meses: más de 5
    expect(diasVacaciones('2021-12-31', 2026)).toBe(14); // 5 años justos: no excede de 5
    expect(diasVacaciones('2014-03-01', 2026)).toBe(28);
    expect(diasVacaciones('2004-01-10', 2026)).toBe(35);
  });
  it('si trabajó menos de medio año, 1 día cada 20 hábiles', () => {
    expect(diasVacaciones('2026-10-13', 2026)).toBe(2); // 80 corridos ≈ 57 hábiles
    expect(diasVacaciones('2026-05-04', 2026)).toBe(14); // más de medio año
    expect(diasVacaciones('2027-01-05', 2026)).toBe(0);
  });
  it('saldo: corresponde menos lo aprobado del año', () => {
    const s = saldoVacaciones('2021-09-01', 2026, [
      { tipo: 'vacaciones', estado: 'aprobada', anio: 2026, desde: '2027-01-05', hasta: '2027-01-14' },
      { tipo: 'vacaciones', estado: 'solicitada', anio: 2026, desde: '2027-02-01', hasta: '2027-02-05' },
      { tipo: 'enfermedad', estado: 'aprobada', anio: null, desde: '2026-03-01', hasta: '2026-03-03' },
    ]);
    expect(s).toEqual({ corresponde: 21, tomados: 10, saldo: 11 });
  });
});

describe('fechas, sueldos y CUIL', () => {
  it('días corridos, antigüedad y días dentro de un período', () => {
    expect(diasCorridos('2026-12-28', '2027-01-03')).toBe(7);
    expect(antiguedadAnios('2021-09-09', '2026-09-08')).toBe(4);
    expect(diasEnPeriodo({ desde: '2026-11-25', hasta: '2026-12-05' }, '2026-12')).toBe(5);
    expect(diasEnPeriodo({ desde: '2026-11-25', hasta: '2026-12-05' }, '2027-01')).toBe(0);
  });
  it('sueldo vigente y vigencias desde el historial mensual', () => {
    const h = [{ vigenteDesde: '2026-01-01', bruto: '5000000' }, { vigenteDesde: '2026-04-01', bruto: '6480000' }];
    expect(sueldoVigente(h, '2026-03-31')!.bruto).toBe('5000000');
    expect(sueldoVigente(h, '2025-12-31')).toBeNull();
    expect(vigenciasDeSueldo([{ periodo: '2026-01', bruto: 5000000 }, { periodo: '2026-02', bruto: 6000000 }, { periodo: '2026-03', bruto: 6000000 }, { periodo: '2026-04', bruto: 0 }])).toEqual([
      { vigenteDesde: '2026-01-01', bruto: '5000000.00' },
      { vigenteDesde: '2026-02-01', bruto: '6000000.00' },
    ]);
  });
  it('CUIL con dígito verificador', () => {
    expect(cuilValido('20-12345678-6')).toBe(true);
    expect(cuilValido('20-12345678-5')).toBe(false);
    expect(cuilValido('123')).toBe(false);
  });
});
