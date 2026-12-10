import { describe, expect, it } from 'vitest';
import { claveConcepto, eerrDeGestion, type Rubro, sugerirRubro } from './gestion';

describe('clasificación de movimientos', () => {
  it('la clave del concepto saca números y fechas', () => {
    expect(claveConcepto('IMPUESTO LEY 19/12/25 00002')).toBe('IMPUESTO LEY');
    expect(claveConcepto('LEY NRO 25.4 22/12/25 00002')).toBe('LEY NRO');
  });
  it('las reglas explícitas ganan', () => {
    const s = sugerirRubro({ concepto: 'COMISION TRA 3050', importe: -100 }, [{ patron: 'comision', signo: 'egreso', rubroId: 'comisiones' }], []);
    expect(s).toEqual({ rubroId: 'comisiones', confianza: 1, motivo: 'regla' });
  });
  it('aprende de la historia, respeta el signo y usa el detalle para distinguir', () => {
    const hist = [
      { concepto: 'IMPUESTO LEY 01/12/25 1', importe: -10, rubroId: 'debcred' },
      { concepto: 'IMPUESTO LEY 02/12/25 2', importe: -12, rubroId: 'debcred' },
      { concepto: 'IMPUESTO LEY 03/12/25 3', importe: -9, rubroId: 'debcred' },
      { concepto: 'OG-TRANSFERE 00200MIN002', detalle: 'LIFE SEGUROS DE PP.0001', importe: 100, rubroId: 'life' },
      { concepto: 'OG-TRANSFERE 00200MIN003', detalle: 'CLARO SA PP.0002', importe: 100, rubroId: 'claro' },
    ];
    expect(sugerirRubro({ concepto: 'IMPUESTO LEY 09/01/26 7', importe: -5 }, [], hist)).toMatchObject({ rubroId: 'debcred', confianza: 1 });
    expect(sugerirRubro({ concepto: 'IMPUESTO LEY 09/01/26 7', importe: 5 }, [], hist)).toBeNull();
    expect(sugerirRubro({ concepto: 'OG-TRANSFERE 00200MIN009', detalle: 'CLARO SA PP.0099', importe: 50 }, [], hist)!.rubroId).toBe('claro');
  });
  it('con pocos ejemplos la confianza baja', () => {
    const s = sugerirRubro({ concepto: 'PAGO X', importe: -1 }, [], [{ concepto: 'PAGO X', importe: -2, rubroId: 'a' }]);
    expect(s!.confianza).toBeCloseTo(1 / 3);
  });
});

describe('EERR de gestión', () => {
  const rubros: Rubro[] = [
    { id: 'i1', categoria: 'Ingresos', subcategoria: 'Claro', orden: 1, excluirDelResultado: false },
    { id: 'g1', categoria: 'RRHH', subcategoria: 'Sueldos', orden: 2, excluirDelResultado: false },
    { id: 'x1', categoria: 'Pagos', subcategoria: 'No Gastos', orden: 9, excluirDelResultado: true },
  ];
  const movs = [
    { fecha: '2026-01-10', importe: 1000, rubroId: 'i1' },
    { fecha: '2026-01-20', importe: -400, rubroId: 'g1' },
    { fecha: '2026-02-05', importe: -50, rubroId: 'x1' },
    { fecha: '2026-02-06', importe: -7, rubroId: null },
    { fecha: '2025-12-31', importe: 999, rubroId: 'i1' },
  ];
  it('suma por rubro y mes, con totales por categoría y resultado sin los excluidos', () => {
    const e = eerrDeGestion(movs, rubros, 2026);
    expect(e.filas.find((f) => f.subcategoria === 'Claro')!.meses[0]).toBe(1000);
    expect(e.filas.find((f) => f.categoria === 'RRHH' && f.subcategoria === null)!.total).toBe(-400);
    expect(e.resultado.meses.slice(0, 2)).toEqual([600, 0]);
    expect(e.ingresos.total).toBe(1000);
    expect(e.sinClasificar.meses[1]).toBe(-7);
  });
  it('convierte a dólares con el tipo de cambio del mes', () => {
    const e = eerrDeGestion(movs, rubros, 2026, (m) => (m === 1 ? 1000 : 1100));
    expect(e.resultado.meses[0]).toBe(0.6);
  });
});
