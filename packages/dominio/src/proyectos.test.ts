import { describe, expect, it } from 'vitest';
import { cobertura, emparejarPersona, margenProyecto, ocupacion } from './proyectos';

const legajos = [
  { id: '1', nombre: 'ACTIS NEUEN IVAN' },
  { id: '2', nombre: 'FERNANDEZ AGUSTIN' },
  { id: '3', nombre: 'LUNA MAXIMILIANO' },
  { id: '4', nombre: 'MARTIN TOMAS' },
  { id: '5', nombre: 'MARTIN TOMAS ALBERTO' },
];

describe('proyectos y horas', () => {
  it('empareja "Nombre Apellido" con "APELLIDO NOMBRE", ignora tildes y paréntesis, y no adivina si hay dos', () => {
    expect(emparejarPersona('Neuen Actis', legajos)?.id).toBe('1');
    expect(emparejarPersona('Agustín Fernandez', legajos)?.id).toBe('2');
    expect(emparejarPersona('Maximiliano Luna (PM)', legajos)?.id).toBe('3');
    expect(emparejarPersona('Tomas Martin', legajos)).toBeNull();
    expect(emparejarPersona('Juliana (PM)', legajos)).toBeNull();
  });
  it('cobertura del contrato', () => {
    expect(cobertura(200, 115)).toMatchObject({ ratio: 0.575, gap: -85, estado: 'debajo' });
    expect(cobertura(80, 91)).toMatchObject({ estado: 'excedido' });
    expect(cobertura(100, 95)).toMatchObject({ estado: 'en_linea' });
    expect(cobertura(null, 10)).toMatchObject({ estado: 'sin_contrato' });
  });
  it('ocupación y sobrecarga', () => {
    const o = ocupacion(160, [{ tipo: 'cliente', horas: 120 }, { tipo: 'id', horas: 60 }]);
    expect(o).toMatchObject({ entregadas: 180, aClientes: 120, facturable: 0.75, sobrecargada: true });
  });
  it('margen real con horas sin costo informadas aparte', () => {
    const m = margenProyecto(1000000, [{ horas: 100, costoHora: 4000 }, { horas: 20, costoHora: null }]);
    expect(m).toMatchObject({ costo: 400000, margen: 600000, margenPorcentaje: 0.6, horasSinCosto: 20 });
  });
});
