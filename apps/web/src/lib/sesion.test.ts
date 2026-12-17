import { describe, expect, it } from 'vitest';
import { sociedadPorDefecto } from './sesion';

describe('sociedad con la que se arranca', () => {
  const activas = [{ id: 'mx', pais: 'MX' }, { id: 'ar', pais: 'AR' }];
  it('quien nunca eligió arranca en la de Argentina', () => expect(sociedadPorDefecto(null, activas)).toBe('ar'));
  it('si eligió una o eligió "todas", se respeta', () => {
    expect(sociedadPorDefecto('mx', activas)).toBeNull();
    expect(sociedadPorDefecto('todas', activas)).toBeNull();
  });
  it('sin Argentina, la primera; sin sociedades, ninguna', () => {
    expect(sociedadPorDefecto(null, [{ id: 'mx', pais: 'MX' }])).toBe('mx');
    expect(sociedadPorDefecto(null, [])).toBeNull();
  });
});
