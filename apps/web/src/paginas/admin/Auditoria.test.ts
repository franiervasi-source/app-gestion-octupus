import { diferencias } from './Auditoria';

describe('diferencias de un cambio', () => {
  it('muestra solo lo que cambió y oculta la trazabilidad', () => {
    const d = diferencias({ antes: { id: 1, nombre_corto: 'A', pais: 'AR', modificado_el: 'x' }, despues: { id: 1, nombre_corto: 'B', pais: 'AR', modificado_el: 'y' } });
    expect(d).toEqual([{ campo: 'nombre corto', antes: 'A', despues: 'B' }]);
  });
});
