import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
type R = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const conSoc = async (r: { set: (k: string, v: string) => unknown }) => (await (r.set('X-Sociedad', soc) as Promise<R>)) as R;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
  await a.post('/api/tipo-cambio', { cotizaciones: [{ fecha: '2026-01-01', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1000 }, { fecha: '2026-02-01', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1250 }] });
});
afterAll(async () => app?.close());

const historia = [
  { cuenta: 'BBVA', fecha: '2026-01-05', concepto: 'IMPUESTO LEY 05/01/26 00003', importe: -1000, categoria: 'Impuestos', subcategoria: 'Deb. Y Cred.' },
  { cuenta: 'BBVA', fecha: '2026-01-06', concepto: 'IMPUESTO LEY 06/01/26 00002', importe: -1200, categoria: 'Impuestos', subcategoria: 'Deb. Y Cred.' },
  { cuenta: 'BBVA', fecha: '2026-01-07', concepto: 'IMPUESTO LEY 07/01/26 00009', importe: -800, categoria: 'Impuestos', subcategoria: 'Deb. Y Cred.' },
  { cuenta: 'BBVA', fecha: '2026-01-10', concepto: 'OG-TRANSFERE 00200MIN002', detalle: 'LIFE SEGUROS DE PP.000000138950', importe: 1000000, categoria: 'Ingresos', subcategoria: 'Life Seguros' },
  { cuenta: 'BBVA', fecha: '2026-01-26', concepto: 'OG-DEBITO 68253HABERES OL', importe: -500000, categoria: 'RRHH', subcategoria: 'Sueldos' },
  { cuenta: 'FIMA', fecha: '2026-01-27', concepto: 'Rescate', importe: 200000, categoria: 'Transferencias', subcategoria: 'Entre cuentas propias' },
];

describe('caja, bancos y gestión', () => {
  it('importa movimientos clasificados, crea cuentas que falten y no duplica al reimportar', async () => {
    const r = await conSoc(a.post('/api/caja/importar', { filas: historia }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ nuevos: 6, repetidos: 0, cuentasNuevas: ['FIMA'] });
    const r2 = await conSoc(a.post('/api/caja/importar', { filas: historia }));
    expect(r2.body).toMatchObject({ nuevos: 0, repetidos: 6 });
  });

  it('un extracto nuevo sin categorías se clasifica solo cuando hay historia suficiente', async () => {
    const r = await conSoc(a.post('/api/caja/importar', { filas: [
      { cuenta: 'BBVA', fecha: '2026-02-03', concepto: 'IMPUESTO LEY 03/02/26 00001', importe: -900 },
      { cuenta: 'BBVA', fecha: '2026-02-04', concepto: 'TRANSFERENCI 30712071601', importe: -15000 },
    ] }));
    expect(r.body).toMatchObject({ nuevos: 2, clasificadosSolos: 1, sinClasificar: 1 });
    const pend = await conSoc(a.get('/api/caja/movimientos?sinClasificar=si'));
    expect(pend.body).toHaveLength(1);
  });

  it('clasificar a mano y crear una regla hace que los próximos se clasifiquen solos', async () => {
    const pend = await conSoc(a.get('/api/caja/movimientos?sinClasificar=si'));
    const rubros = (await a.get('/api/gestion/rubros')).body as { id: string; categoria: string; subcategoria: string }[];
    const otros = rubros.find((x) => x.subcategoria === 'Otros gastos')!;
    const c = await conSoc(a.post('/api/caja/movimientos/clasificar', { ids: [pend.body[0].id], rubroId: otros.id, regla: { patron: 'TRANSFERENCI 30712071601', signo: 'egreso' } }));
    expect(c.body.clasificados).toBe(1);
    const r = await conSoc(a.post('/api/caja/importar', { filas: [{ cuenta: 'BBVA', fecha: '2026-02-20', concepto: 'TRANSFERENCI 30712071601', importe: -7000 }] }));
    expect(r.body.clasificadosSolos).toBe(1);
  });

  it('saldos por cuenta', async () => {
    const r = await conSoc(a.get('/api/caja/cuentas'));
    const bbva = r.body.find((c: { nombre: string }) => c.nombre === 'BBVA');
    expect(bbva.saldo).toBe((-1000 - 1200 - 800 + 1000000 - 500000 - 900 - 15000 - 7000).toFixed(2));
  });

  it('con saldo inicial a una fecha, solo se suman los movimientos posteriores', async () => {
    const bbva = (await conSoc(a.get('/api/caja/cuentas'))).body.find((c: { nombre: string }) => c.nombre === 'BBVA');
    // Saldo del extracto al cierre del 31/01: los movimientos de enero ya están adentro
    const r = await conSoc(a.patch(`/api/caja/cuentas/${bbva.id}`, { saldoInicial: 600000, fechaSaldoInicial: '2026-01-31' }));
    expect(r.status).toBe(200);
    const despues = (await conSoc(a.get('/api/caja/cuentas'))).body.find((c: { nombre: string }) => c.nombre === 'BBVA');
    expect(despues.saldo).toBe((600000 - 900 - 15000 - 7000).toFixed(2));
    await conSoc(a.patch(`/api/caja/cuentas/${bbva.id}`, { saldoInicial: 0, fechaSaldoInicial: null }));
  });

  it('EERR de gestión en pesos y en dólares, sin las transferencias entre cuentas', async () => {
    const ars = await conSoc(a.get('/api/gestion/eerr?anio=2026'));
    expect(ars.status).toBe(200);
    expect(ars.body.moneda).toBe('ARS');
    expect(ars.body.ingresos.meses[0]).toBe(1000000);
    expect(ars.body.resultado.meses[0]).toBe(1000000 - 500000 - 3000);
    const usd = await conSoc(a.get('/api/gestion/eerr?anio=2026&moneda=USD'));
    expect(usd.body.resultado.meses[0]).toBe(497);
    expect(usd.body.resultado.meses[1]).toBeCloseTo(-(900 + 15000 + 7000) / 1250, 2);
    const consolidado = await a.get('/api/gestion/eerr?anio=2026');
    expect(consolidado.body.moneda).toBe('USD');
  });

  it('el resumen para accionistas trae resultado, margen, clientes y caja', async () => {
    const r = await conSoc(a.get('/api/gestion/resumen?anio=2026'));
    expect(r.status).toBe(200);
    expect(r.body.clientes[0]).toMatchObject({ cliente: 'Life Seguros', total: 1000 });
    expect(r.body.caja.length).toBeGreaterThan(0);
    expect(r.body.margen).toBeGreaterThan(0);
  });
});
