import { interpretar } from './TipoCambio';

describe('pegar cotizaciones desde Excel', () => {
  it('entiende formato argentino y fecha ISO', () => {
    const r = interpretar('05/12/2026\t1.475,50\n2026-12-06;1480\n\n7/12/2026 1490,25');
    expect(r.errores).toEqual([]);
    expect(r.filas).toEqual([
      { fecha: '2026-12-05', valor: 1475.5 },
      { fecha: '2026-12-06', valor: 1480 },
      { fecha: '2026-12-07', valor: 1490.25 },
    ]);
  });
  it('marca las líneas que no entiende', () => {
    expect(interpretar('hola\n05/12/2026\t-3').errores).toEqual([1, 2]);
  });
});
