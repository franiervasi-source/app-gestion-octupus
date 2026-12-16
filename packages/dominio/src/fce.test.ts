import { describe, expect, it } from 'vitest';
import { leyendaTipoCambio, minimoFce, propuestaFce } from './fce';

describe('factura de crédito electrónica MiPyME', () => {
  it('toma el mínimo vigente a la fecha', () => {
    expect(minimoFce('2026-04-13').monto).toBe(3958316);
    expect(minimoFce('2026-12-14').monto).toBe(5549862);
  });

  it('propone FCE solo para gran empresa que la acepta y cuando el total llega al mínimo', () => {
    // FCE 0007-00000267 a Edenor del 14/12/2026: $ 7.687.251
    expect(propuestaFce({ recibeFce: true, totalLocal: 7687251, fecha: '2026-12-14' }).fce).toBe(true);
    // Las facturas chicas de Edenor (≈ $ 1,8 millones) salen como Factura A común
    const chica = propuestaFce({ recibeFce: true, totalLocal: 1789680.75, fecha: '2026-10-13' });
    expect(chica).toMatchObject({ fce: false });
    expect(chica.motivo).toMatch(/no llega al mínimo/);
    expect(propuestaFce({ recibeFce: false, totalLocal: 9e9, fecha: '2026-12-14' }).fce).toBe(false);
    expect(propuestaFce({ recibeFce: true, motivoSinFce: 'pide factura común por su régimen', totalLocal: 9e9, fecha: '2026-12-14' }).motivo).toMatch(/no acepta FCE/);
  });

  it('arma la leyenda del tipo de cambio como en las facturas de Octupus', () => {
    expect(leyendaTipoCambio(1629, '2026-12-11')).toBe('TC BNA DIVISA VENTA $1629.00| 11/12/2026');
  });
});
