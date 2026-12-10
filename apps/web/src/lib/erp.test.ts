import { describe, expect, it } from 'vitest';
import { aFecha, aNumero, leerArchivoErp } from './erp';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('archivos del ERP', () => {
  it('fechas e importes', () => {
    expect(aFecha(d('2026-01-31'))).toBe('2026-01-31');
    expect(aFecha('5/3/2026')).toBe('2026-03-05');
    expect(aFecha(null)).toBeNull();
    expect(aNumero(' 14.658.892.938,99')).toBe(14658892938.99);
    expect(aNumero(1234.5)).toBe(1234.5);
    expect(aNumero('')).toBe(0);
  });

  it('lee el libro diario, salteando la fila de totales', () => {
    const filas = [
      [null, 'Mod.', 'Fecha', 'Asiento', 'Código', 'Descripción', 'Debe', 'Haber', 'Tipo', 'Concepto', 'Comprobante', 'Número', 'Departamento', 'Razón Social', 'Empresa'],
      [null, null, d('2026-01-15'), 2, 1131, 'Deudores por Ventas', 1210, 0, 'Ventas', 'Factura A', 'FC', 600000181, 'Administracion', 'URBANO', 'PIZQUIZ'],
      [null, null, d('2026-01-15'), 2, 411, 'Ventas', 0, 1210, 'Ventas', 'Factura A', 'FC', 600000181, 'Administracion', 'URBANO', 'PIZQUIZ'],
      [null, null, null, null, null, null, ' 1.210,00', ' 1.210,00', null, null, null, null, null, null, null],
    ];
    const r = leerArchivoErp('Libro_Diario.xlsx', filas);
    expect(r).toMatchObject({ tipo: 'diario', desde: '2026-01-15', hasta: '2026-01-15', debe: 1210, haber: 1210 });
    if (r.tipo !== 'diario') throw new Error();
    expect(r.lineas).toHaveLength(2);
    expect(r.lineas[1]).toMatchObject({ cuenta: '411', descripcion: 'Ventas', haber: 1210, concepto: 'Factura A', numero: '600000181', razonSocial: 'URBANO' });
  });

  it('lee IVA compras distinguiendo la condición del importe de IVA', () => {
    const filas = [
      [null, 'DDJJ', 'Fecha', 'Compr.', 'Letra', 'Número', 'Razón Social', 'IVA', 'CUIT', 'Gravado', 'NoGravado', 'Iva', 'Ret.IVA', 'Perc.IVA', 'Otras Impuestos', 'Total', 'Empresa'],
      [null, d('2026-11-01'), d('2026-11-01'), 'FC', 'A', '00002-00027542', 'SCAGLIA', 'R.I', '30-70784126-1', 74307, 0, 15604.47, 0, 0, 0, 89911.47, 'PIZQUIZ'],
    ];
    const r = leerArchivoErp('IVA.xlsx', filas);
    expect(r).toMatchObject({ tipo: 'iva', libro: 'compras', total: 89911.47 });
    if (r.tipo !== 'iva') throw new Error();
    expect(r.filas[0]).toMatchObject({ condicionIva: 'R.I', iva: 15604.47, gravado: 74307, numero: '00002-00027542' });
  });

  it('IVA ventas, mayor y archivos que no son del ERP', () => {
    const ventas = leerArchivoErp('IVA_Ventas.xlsx', [[null, 'Fecha', 'Compr.', 'Letra', 'Número', 'Razón Social', 'IVA', 'CUIT', 'Gravado', 'NoGravado', 'Iva', 'Ret.IVA', 'Perc.IVA', 'Otras Impuestos', 'Total'], [null, d('2026-11-02'), 'FC', 'A', 600000181, 'URBANO', 'R.I', '30-70828643-1', 100, 0, 21, 0, 0, 0, 121]]);
    expect(ventas).toMatchObject({ tipo: 'iva', libro: 'ventas', total: 121 });
    expect(leerArchivoErp('Mayores.xlsx', [['Cuenta', 'Descripcion', 'Fecha', 'Asiento', 'Debe', 'Haber', 'Saldo']]).tipo).toBe('mayor');
    expect(leerArchivoErp('otro.xlsx', [['a', 'b']]).tipo).toBe('desconocido');
  });
});
