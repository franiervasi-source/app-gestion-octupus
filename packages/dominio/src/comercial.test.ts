import { describe, expect, it } from 'vitest';
import { costoHoraPerfil, costoMensualPerfil, eerrDelDeal, forecastMensual, probabilidadDe, validarEtapa, valorTotal } from './comercial';
import { precioConMargen } from './costo-hora';

const senior = { salario: 7000000, porcentajeCostoCompania: 0.5, adicionalRRHH: 100000, horasMes: 151.8 };

describe('matriz salarial (hoja HH Eng)', () => {
  it('costo mensual y costo hora en pesos y en dólares', () => {
    expect(costoMensualPerfil(senior).toNumber()).toBe(10600000);
    expect(costoHoraPerfil(senior).toNumber()).toBeCloseTo(69828.722, 2);
    expect(costoHoraPerfil(senior, 1520).toNumber()).toBeCloseTo(45.94, 2);
  });
  it('precio con margen bruto objetivo', () => {
    expect(precioConMargen(45, 0.55).toNumber()).toBe(100);
    expect(() => precioConMargen(1, 1)).toThrow();
  });
});

describe('EERR del deal', () => {
  it('servicios con margen, suscripción con precio fijo, comisión del 4 % de la contribución', () => {
    const e = eerrDelDeal(
      [
        { tipo: 'servicios', descripcion: 'Consultor Senior', cantidad: 2, horas: 100, costoUnitario: 45 },
        { tipo: 'suscripcion', descripcion: 'Oction+', cantidad: 12, costoUnitario: 300, precioUnitario: 500 },
      ],
      { margenObjetivo: 0.55, tasaImpuestos: 0.03 },
    );
    expect(e.lineas[0]).toMatchObject({ costo: expect.anything() });
    expect(e.lineas[0].costo.toNumber()).toBe(9000);
    expect(e.lineas[0].precio.toNumber()).toBe(20000);
    expect(e.ventas.toNumber()).toBe(26000);
    expect(e.costoDirecto.toNumber()).toBe(12600);
    expect(e.impuestos.toNumber()).toBe(780);
    expect(e.contribucionMarginal.toNumber()).toBe(12620);
    expect(e.comisionVenta.toNumber()).toBe(504.8);
    expect(e.margenPorcentaje!.toNumber()).toBeCloseTo(0.4854, 3);
  });
  it('managed services usa el margen de annuity (35 %)', () => {
    const e = eerrDelDeal([{ tipo: 'managed', descripcion: 'Soporte', cantidad: 1, horas: 10, costoUnitario: 65 }]);
    expect(e.ventas.toNumber()).toBe(1000);
  });
});

describe('pipeline y forecast', () => {
  it('probabilidad por etapa y valor total', () => {
    expect(probabilidadDe({ etapa: 'propuesta', probabilidad: null }).toNumber()).toBe(0.5);
    expect(probabilidadDe({ etapa: 'propuesta', probabilidad: 0.8 }).toNumber()).toBe(0.8);
    expect(valorTotal({ montoMensual: 1000, meses: 12, montoUnico: 5000 }).toNumber()).toBe(17000);
  });
  it('reparte el monto mensual desde el inicio y pondera por probabilidad; las perdidas no suman', () => {
    const f = forecastMensual([
      { etapa: 'negociacion', probabilidad: null, montoMensual: 1000, meses: 3, montoUnico: 500, inicioEstimado: '2027-02-01', fechaCierre: null },
      { etapa: 'calificada', probabilidad: null, montoMensual: 2000, meses: 2, montoUnico: null, inicioEstimado: null, fechaCierre: '2027-03-15' },
      { etapa: 'perdida', probabilidad: null, montoMensual: 9999, meses: 12, montoUnico: null, inicioEstimado: '2027-02-01', fechaCierre: null },
    ]);
    expect([...f.keys()]).toEqual(['2027-02', '2027-03', '2027-04', '2027-05']);
    expect(f.get('2027-02')!.total.toNumber()).toBe(1500);
    expect(f.get('2027-02')!.ponderado.toNumber()).toBe(1125);
    expect(f.get('2027-04')!.total.toNumber()).toBe(3000);
    expect(f.get('2027-04')!.ponderado.toNumber()).toBe(750 + 500);
  });
  it('perder exige motivo', () => {
    expect(validarEtapa('perdida', '')).toContain('motivo');
    expect(validarEtapa('perdida', 'Precio')).toBeNull();
  });
});
