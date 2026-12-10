import { describe, expect, it } from 'vitest';
import { leerExtracto } from './caja';

describe('lectura de extractos', () => {
  it('lee la hoja Movimientos del EERR: débitos negativos, créditos positivos y categorías', () => {
    const r = leerExtracto([
      ['Banco', 'Fecha', 'Fecha Valor', 'Concepto', 'Codigo', 'Número Documento', 'Oficina', 'Crédito', 'Débito', 'Detalle', 'Column 1', 'Categoría', 'Subcategoría', 'Detalle adic.'],
      ['BBVA', new Date('2025-12-22T00:00:00Z'), '19-12-2025', 'IMPUESTO LEY 19/12/25 00002', '589', '', 'x', '', -1254, '', 'Saldo', 'Impuestos', 'Deb. Y Cred.', null],
      ['BBVA', new Date('2025-12-22T00:00:00Z'), '22-12-2025', 'DNET CREDITO NE3196696', '983', '', 'x', 7494917.5, '', 'CTE URBANO', '', 'Ingresos', 'Urbano', null],
      ['Caja', new Date('2026-04-08T00:00:00Z'), null, null, null, null, null, null, -2740000, null, null, 'Impuestos', 'Internos', null],
    ]);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ cuenta: 'BBVA', fecha: '2025-12-22', importe: -1254, categoria: 'Impuestos', subcategoria: 'Deb. Y Cred.' });
    expect(r[1].importe).toBe(7494917.5);
    expect(r[2]).toMatchObject({ cuenta: 'Caja', concepto: null, importe: -2740000 });
  });
  it('extracto simple con Importe y débitos positivos en columna Débito', () => {
    const r = leerExtracto([['Fecha', 'Descripción', 'Débito', 'Crédito'], ['05/01/2026', 'COMISION', '1.234,50', ''], ['06/01/2026', 'TRANSF', '', '10.000,00']], 'Galicia');
    expect(r.map((x) => [x.cuenta, x.fecha, x.importe])).toEqual([['Galicia', '2026-01-05', -1234.5], ['Galicia', '2026-01-06', 10000]]);
  });
});
