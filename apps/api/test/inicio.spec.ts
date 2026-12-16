import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
});
afterAll(async () => app?.close());

describe('inicio personal', () => {
  it('cuenta las pantallas que usa y las devuelve de la más usada a la menos', async () => {
    for (const x of ['compras', 'compras', 'diario']) expect((await a.post('/api/inicio/uso', { aplicacion: x })).status).toBe(201);
    expect((await a.post('/api/inicio/uso', { aplicacion: 'no válida!' })).status).toBe(400);
    const r = await a.get('/api/inicio/uso');
    expect(r.body.map((x: { aplicacion: string; visitas: number }) => [x.aplicacion, x.visitas])).toEqual([['compras', 2], ['diario', 1]]);
  });

  it('pendientes: los anota, ordena por prioridad, marca hechos y borra', async () => {
    expect((await a.post('/api/inicio/pendientes', { texto: 'x' })).status).toBe(400);
    await a.post('/api/inicio/pendientes', { texto: 'Conciliar BBVA', prioridad: 'baja' });
    const alta = (await a.post('/api/inicio/pendientes', { texto: 'Facturar a Claro', prioridad: 'alta', vence: '2026-12-20' })).body;
    let l = (await a.get('/api/inicio/pendientes')).body;
    expect(l.map((p: { texto: string }) => p.texto)).toEqual(['Facturar a Claro', 'Conciliar BBVA']);
    const h = await a.patch(`/api/inicio/pendientes/${alta.id}`, { hecho: true });
    expect(h.body.hecho).toBe(true);
    expect(h.body.hechoEl).toBeTruthy();
    l = (await a.get('/api/inicio/pendientes')).body;
    expect(l.map((p: { texto: string }) => p.texto)).toEqual(['Conciliar BBVA', 'Facturar a Claro']);
    expect((await a.delete(`/api/inicio/pendientes/${alta.id}`)).status).toBe(200);
    expect((await a.get('/api/inicio/pendientes')).body.length).toBe(1);
  });

  it('actividad: lo último que hizo el usuario, en palabras', async () => {
    const soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
    await a.post('/api/compras/proveedores', { nombre: 'Proveedor del inicio' }).set('X-Sociedad', soc);
    const r = await a.get('/api/inicio/actividad');
    expect(r.body[0]).toMatchObject({ texto: 'Creaste un proveedor', detalle: 'Proveedor del inicio', ruta: '/compras/proveedores' });
    // Varios iguales en el mismo minuto (una importación) quedan en una línea
    for (const n of ['Otro A', 'Otro B']) await a.post('/api/compras/proveedores', { nombre: n }).set('X-Sociedad', soc);
    const r2 = await a.get('/api/inicio/actividad');
    expect(r2.body[0]).toMatchObject({ texto: 'Creaste 3 proveedores', detalle: '' });
  });
});
