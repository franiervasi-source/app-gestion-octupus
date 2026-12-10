import { describe, expect, it } from 'vitest';
import { lineasParaApi } from './comercial';

describe('líneas del cotizador', () => {
  it('convierte textos a números, descarta vacías y no manda costo si hay perfil', () => {
    const r = lineasParaApi([
      { tipo: 'servicios', descripcion: 'Senior', perfilId: 'p1', cantidad: '2', horas: '160', costoUnitario: '99', precioUnitario: '' },
      { tipo: 'suscripcion', descripcion: 'Licencia', perfilId: null, cantidad: '12', horas: '', costoUnitario: '300,5', precioUnitario: '500' },
      { tipo: 'producto', descripcion: '  ', perfilId: null, cantidad: '1', horas: '', costoUnitario: '', precioUnitario: '' },
    ]);
    expect(r).toEqual([
      { tipo: 'servicios', descripcion: 'Senior', perfilId: 'p1', cantidad: 2, horas: 160, costoUnitario: null, precioUnitario: null },
      { tipo: 'suscripcion', descripcion: 'Licencia', perfilId: null, cantidad: 12, horas: null, costoUnitario: 300.5, precioUnitario: 500 },
    ]);
  });
});
