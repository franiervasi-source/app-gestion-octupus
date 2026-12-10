import { describe, expect, it } from 'vitest';
import { leerHoja } from './proyectos';

describe('reporte de proyectos', () => {
  it('lee horas entregadas, contratadas y capacidad', () => {
    const d = new Date('2026-05-01T00:00:00Z');
    expect(leerHoja([['Periodo', 'Recurso', 'Cod. Proyecto', 'Cliente (A)', 'País (A)', 'Unidad de Negocio', 'Tipo', 'Horas'], [d, 'Randy Rozo', 'Edenor - AA - Oction+', 'Edenor', 'Argentina', 'Automation', 'Cliente', 50], [d, 'x', 'y', '', '', '', '', null]])).toEqual([
      { periodo: '2026-05', recurso: 'Randy Rozo', proyecto: 'Edenor - AA - Oction+', cliente: 'Edenor', pais: 'Argentina', unidad: 'Automation', tipo: 'Cliente', detalle: null, horas: 50 },
    ]);
    expect(leerHoja([['Periodo', 'Cod. Proyecto', 'Cliente (A)', 'Unidad (A)', 'Detalle (A)', 'Contrato'], [d, 'Claro - PP - Obsolesencia', 'Claro', 'Power Platforms', 'Obsolesencia', 100]])[0]).toMatchObject({ proyecto: 'Claro - PP - Obsolesencia', unidad: 'Power Platforms', detalle: 'Obsolesencia', horas: 100 });
    expect(leerHoja([['Periodo', 'Capacity', 'Unidad de Negocio', 'Tipo', 'Horas'], [d, 'Edgardo Scrimaglia', 'Automation', 'I+D', 60]])[0]).toMatchObject({ recurso: 'Edgardo Scrimaglia', tipo: 'I+D', horas: 60 });
  });
});
