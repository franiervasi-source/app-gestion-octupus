import { describe, expect, it } from 'vitest';
import { baseSinIva, calcularRetencionGanancias, impuestoPorEscala, type Regimen, type Tramo } from './retenciones';

const servicios: Regimen = { codigo: 94, concepto: 'Locaciones de obra y/o servicios', alicuotaInscripto: 0.02, escala: null, alicuotaNoInscripto: 0.28, minimoNoSujeto: 67170, retencionMinimaInscripto: 240, retencionMinimaNoInscripto: 240 };
const profesionales: Regimen = { codigo: 119, concepto: 'Profesiones liberales y oficios', alicuotaInscripto: null, escala: 'profesionales', alicuotaNoInscripto: 0.28, minimoNoSujeto: 160000, retencionMinimaInscripto: 240, retencionMinimaNoInscripto: 240 };
const escala119: Tramo[] = [
  [0, 71000, 0, 0.05], [71000, 142000, 3550, 0.09], [142000, 213000, 9940, 0.12], [213000, 284000, 18460, 0.15],
  [284000, 426000, 29110, 0.19], [426000, 568000, 56090, 0.23], [568000, 852000, 88750, 0.27], [852000, null, 165430, 0.31],
].map(([desde, hasta, fijo, porcentaje]) => ({ desde: desde!, hasta, fijo: fijo!, porcentaje: porcentaje! }));
const base = { tramos: escala119, inscripto: true, excluido: false, basesAnterioresDelMes: 0, retenidoEnElMes: 0 };

describe('retención de Ganancias RG 830', () => {
  it('servicios a inscripto: 2 % sobre lo que supera el mínimo', () => {
    const r = calcularRetencionGanancias({ ...base, regimen: servicios, base: 1000000 });
    expect(r.retencion.toNumber()).toBe(18656.6); // (1.000.000 − 67.170) × 2 %
  });
  it('acumula los pagos del mes y descuenta lo ya retenido', () => {
    const p1 = calcularRetencionGanancias({ ...base, regimen: servicios, base: 500000 });
    const p2 = calcularRetencionGanancias({ ...base, regimen: servicios, base: 500000, basesAnterioresDelMes: 500000, retenidoEnElMes: p1.retencion });
    expect(p1.retencion.plus(p2.retencion).toNumber()).toBe(18656.6);
    expect(p2.retencion.toNumber()).toBe(10000);
  });
  it('debajo del mínimo no sujeto no retiene; debajo de la retención mínima tampoco', () => {
    expect(calcularRetencionGanancias({ ...base, regimen: servicios, base: 60000 }).retencion.toNumber()).toBe(0);
    const r = calcularRetencionGanancias({ ...base, regimen: servicios, base: 70000 }); // 2 % de 2.830 = 56,60
    expect(r.retencion.toNumber()).toBe(0);
    expect(r.motivo).toContain('mínima');
  });
  it('no inscripto: sin mínimo no sujeto y alícuota mayor', () => {
    expect(calcularRetencionGanancias({ ...base, regimen: servicios, base: 100000, inscripto: false }).retencion.toNumber()).toBe(28000);
  });
  it('profesionales: escala sobre lo que supera 160.000', () => {
    expect(impuestoPorEscala(100000, escala119).toNumber()).toBe(3550 + 29000 * 0.09);
    const r = calcularRetencionGanancias({ ...base, regimen: profesionales, base: 400000 });
    expect(r.retencion.toNumber()).toBe(18460 + 27000 * 0.15); // 240.000 sujetos
  });
  it('con certificado de exclusión no retiene', () => {
    expect(calcularRetencionGanancias({ ...base, regimen: servicios, base: 1000000, excluido: true }).retencion.toNumber()).toBe(0);
  });
  it('la base es sin IVA', () => {
    expect(baseSinIva([{ importe: 121000, netoMasNoGravado: 100000, total: 121000 }]).toNumber()).toBe(100000);
  });
});
