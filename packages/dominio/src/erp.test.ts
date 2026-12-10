import { describe, expect, it } from 'vitest';
import { categoriaPorDefecto, cuadra, esAsientoDeCierre, importeResultado, tipoCuentaErp } from './erp';

describe('contabilidad del ERP', () => {
  it('tipo de cuenta por el primer dígito', () => {
    expect(tipoCuentaErp('1131')).toBe('activo');
    expect(tipoCuentaErp('21111')).toBe('pasivo');
    expect(tipoCuentaErp('332')).toBe('patrimonio');
    expect(tipoCuentaErp('411')).toBe('ingreso');
    expect(tipoCuentaErp('52511')).toBe('egreso');
    expect(tipoCuentaErp('611')).toBe('egreso');
  });
  it('agrupa las cuentas de resultado', () => {
    expect(categoriaPorDefecto('411', 'Ventas')).toBe('Ingresos');
    expect(categoriaPorDefecto('5111', 'Sueldos Directos')).toBe('RRHH');
    expect(categoriaPorDefecto('51216', 'Cobertura Medica Directa')).toBe('RRHH');
    expect(categoriaPorDefecto('52214', 'Honorarios Directores')).toBe('RRHH');
    expect(categoriaPorDefecto('52212', 'Dif.de Cambio')).toBe('Resultados financieros');
    expect(categoriaPorDefecto('51725', 'Seguros Varios')).toBe('Seguros');
    expect(categoriaPorDefecto('51823', 'Gastos de MKT')).toBe('Comercial y marketing');
    expect(categoriaPorDefecto('52313', 'Abonos de Tecnologia')).toBe('Sistemas y tecnología');
    expect(categoriaPorDefecto('52423', 'Certificaciones Contables')).toBe('Honorarios');
    expect(categoriaPorDefecto('5230', 'Fletes')).toBe('Otros egresos');
    expect(categoriaPorDefecto('52412', 'Impuesto a las Ganancias')).toBe('Impuesto a las ganancias');
    expect(categoriaPorDefecto('52511', 'Mantenimiento de Cuenta')).toBe('Bancos');
    expect(categoriaPorDefecto('1120', 'Banco Frances')).toBeNull();
  });
  it('signo del resultado, cierre y cuadre', () => {
    expect(importeResultado({ fecha: '2026-01-01', cuentaCodigo: '411', debe: 0, haber: 100 }).toNumber()).toBe(100);
    expect(importeResultado({ fecha: '2026-01-01', cuentaCodigo: '5111', debe: 40, haber: 0 }).toNumber()).toBe(-40);
    expect(esAsientoDeCierre('Asiento de Apertura')).toBe(true);
    expect(esAsientoDeCierre('Factura A')).toBe(false);
    expect(cuadra([{ fecha: '', cuentaCodigo: '1', debe: 10, haber: 0 }, { fecha: '', cuentaCodigo: '2', debe: 0, haber: 10 }]).diferencia.toNumber()).toBe(0);
  });
});
