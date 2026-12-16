import { describe, expect, it } from 'vitest';
import { normalizarTexto, rangoDe } from './Filtros';

describe('filtros de las listas', () => {
  it('arma el rango de cada período', () => {
    expect(rangoDe('mes', '', '', '2026-12-16')).toEqual(['2026-12-01', '2026-12-31']);
    expect(rangoDe('mes-anterior', '', '', '2026-01-10')).toEqual(['2025-12-01', '2025-12-31']);
    expect(rangoDe('mes-anterior', '', '', '2026-03-05')).toEqual(['2026-02-01', '2026-02-28']);
    expect(rangoDe('anio', '', '', '2026-12-16')).toEqual(['2026-01-01', '2026-12-31']);
    expect(rangoDe('fechas', '2026-12-10', '', '2026-12-16')).toEqual(['2026-12-10', '9999-12-31']);
    expect(rangoDe('todo', '2026-12-10', '2026-12-11')).toEqual(['0000-01-01', '9999-12-31']);
  });
  it('busca sin importar tildes ni mayúsculas', () => {
    expect(normalizarTexto('Órdenes de PAGO')).toBe('ordenes de pago');
  });
});
