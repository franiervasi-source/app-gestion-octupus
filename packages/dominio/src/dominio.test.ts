import { describe, expect, it } from 'vitest';
import { costoHoraTeorico, horasUtilesMensuales, PARAMETROS_POR_DEFECTO, precioConMargen, sueldoProyectado } from './costo-hora';
import { convertir, cotizacionVigente, type Cotizacion } from './moneda';
import { participacionEfectiva } from './participacion';

describe('costo hora teórico', () => {
  it('horas útiles con 22 días, 8 h, 15 días de vacaciones y 90 % ≈ 149,4 h', () => {
    expect(horasUtilesMensuales(PARAMETROS_POR_DEFECTO).toDecimalPlaces(1).toNumber()).toBe(149.4);
  });
  it('sin inflación, el sueldo proyectado es el mismo', () => {
    expect(sueldoProyectado(1000, PARAMETROS_POR_DEFECTO).toNumber()).toBe(1000);
  });
  it('proyecta 6 meses con 2 % mensual compuesto', () => {
    const v = sueldoProyectado(1000, { ...PARAMETROS_POR_DEFECTO, inflacionMensual: 0.02 });
    expect(v.toDecimalPlaces(2).toNumber()).toBe(1126.16);
  });
  it('Consultor Senior del Excel HH Eng: 7.000.000 + 50 % + 100.000 sobre 151,8 h ≈ 69.829 $/h', () => {
    // Reproduce la planilla: 176 h × 0,9 ÷ 1,0435 (factor licencia) = 151,8 h
    const p = { ...PARAMETROS_POR_DEFECTO, adicionalFijoRRHH: 100000, diasVacacionesAnio: 0, ocupacion: 0.9 / (24 / 23) };
    expect(costoHoraTeorico(7000000, p).toDecimalPlaces(0).toNumber()).toBe(69829);
  });
  it('precio con 55 % de margen bruto', () => {
    expect(precioConMargen(45, 0.55).toNumber()).toBe(100);
  });
  it('rechaza margen de 100 %', () => {
    expect(() => precioConMargen(10, 1)).toThrow();
  });
});

describe('tipo de cambio', () => {
  const tc: Cotizacion[] = [
    { fecha: '2026-11-01', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1450 },
    { fecha: '2026-11-15', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1480 },
    { fecha: '2026-11-15', moneda: 'USD', monedaBase: 'ARS', tipo: 'CCL', valor: 1520 },
  ];
  it('toma la última cotización anterior o igual a la fecha', () => {
    expect(cotizacionVigente(tc, 'USD', 'ARS', 'BNA_VENDEDOR', '2026-11-10')?.valor).toBe(1450);
    expect(cotizacionVigente(tc, 'USD', 'ARS', 'BNA_VENDEDOR', '2026-11-20')?.valor).toBe(1480);
    expect(cotizacionVigente(tc, 'USD', 'ARS', 'BNA_VENDEDOR', '2026-10-01')).toBeUndefined();
  });
  it('convierte en ambos sentidos', () => {
    const c = tc[1];
    expect(convertir(100, 'USD', 'ARS', c).toNumber()).toBe(148000);
    expect(convertir(148000, 'ARS', 'USD', c).toNumber()).toBe(100);
    expect(convertir(5, 'ARS', 'ARS').toNumber()).toBe(5);
  });
});

describe('cascada societaria', () => {
  it('multiplica por los caminos y suma', () => {
    const p = [
      { duena: 'juan', poseida: 'latam', porcentaje: 0.5 },
      { duena: 'latam', poseida: 'mx', porcentaje: 0.58 },
      { duena: 'juan', poseida: 'mx', porcentaje: 0.1 },
    ];
    expect(participacionEfectiva(p, 'juan', 'mx').toNumber()).toBe(0.39);
  });
  it('detecta ciclos', () => {
    expect(() => participacionEfectiva([{ duena: 'a', poseida: 'b', porcentaje: 1 }, { duena: 'b', poseida: 'a', porcentaje: 1 }], 'a', 'c')).toThrow();
  });
});
