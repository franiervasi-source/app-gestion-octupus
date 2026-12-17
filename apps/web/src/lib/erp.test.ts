import { describe, expect, it } from 'vitest';
import { aFecha, aNumero, leerArchivoErp, leerCarteraProveedores, leerComprobantesAPagar } from './erp';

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

describe('Excel de APPLYSYS para la copia', () => {
  it('suma lo que se le debe a cada proveedor en "Comprobantes a Pagar"', () => {
    const filas = [
      ['Comprobantes a Pagar'],
      ['Vto.', 'Fecha', 'Días', 'Nivel 1', 'Proveedor', 'Comprobante', 'Total $', 'Cuota', 'Importe a Pagar'],
      ['30/06/2026', '30/06/2026', 169, '', 'IMPPQ0002 - AFIP RET GCIAS PQ', 'FC - C - 100062026', '2.092.207,80', 1, '2.092.207,80'],
      ['21/07/2026', '21/07/2026', 148, '', 'IMPPQ0002 - AFIP RET GCIAS PQ', 'FC - C - 121072026', 69171.95, 1, 69171.95],
      ['01/12/2026', '01/12/2026', 15, '', 'P0012281 - BAKER MCKENZIE SC', 'OP - 400020912', '1.588.999,70', 1, '-1.588.999,70'],
      ['', '', '', '', '', '', '', '', '572.380,05'],
    ];
    const r = leerComprobantesAPagar(filas);
    expect(r.comprobantes).toBe(3);
    expect(r.porProveedor).toEqual([{ razonSocial: 'AFIP RET GCIAS PQ', importe: 2161379.75 }, { razonSocial: 'BAKER MCKENZIE SC', importe: -1588999.7 }]);
    expect(r.total).toBe(572380.05);
    expect(() => leerComprobantesAPagar([['Fecha', 'Cliente']])).toThrow(/Comprobantes a Pagar/);
  });

  it('lee la cartera de proveedores con CUIT, IVA, plazo y Ganancias', () => {
    const filas = [
      ['ProveedorCodigo', 'ProveedorRazonSocial', 'RazonSocial1', 'Internet', 'CondicionPago', 'IvaCondicion', 'Cuit', 'Ganancias'],
      ['Unico', 'Unico', 'Unico', '', 'CONTADO', 'IVA RESPONSABLE INSCRIPTO', '', 'Si'],
      ['P1', 'MEDICUS SOCIEDAD ANONIMA', 'Medicus S.A.', 'pagos@medicus.com.ar', 'CONTADO', 'IVA RESPONSABLE INSCRIPTO', '30546771314', 'Si'],
      ['P2', 'TIVIT ARGENTINA S.R.L.', 'Tivit Argentina S.R.L.', 'www.tivit.com', '30 DIAS FECHA FACTURA', 'IVA RESPONSABLE INSCRIPTO', '30-65753556-3', 'Si'],
      ['P3', 'AFIP RET GCIAS PQ', '', '', 'CONTADO', 'RESPONSABLE MONOTRIBUTISTA', '00-00000000-0', 'No'],
    ];
    expect(leerCarteraProveedores(filas)).toEqual([
      { razonSocial: 'MEDICUS SOCIEDAD ANONIMA', razonSocialLegal: 'Medicus S.A.', cuit: '30-54677131-4', condicionIva: 'Responsable inscripto', plazoPagoDias: 0, inscriptoGanancias: true, email: 'pagos@medicus.com.ar' },
      { razonSocial: 'TIVIT ARGENTINA S.R.L.', razonSocialLegal: 'Tivit Argentina S.R.L.', cuit: '30-65753556-3', condicionIva: 'Responsable inscripto', plazoPagoDias: 30, inscriptoGanancias: true, email: null },
      { razonSocial: 'AFIP RET GCIAS PQ', razonSocialLegal: null, cuit: null, condicionIva: 'Monotributo', plazoPagoDias: 0, inscriptoGanancias: false, email: null },
    ]);
  });
});
