import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
type R = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const S = async (r: { set: (k: string, v: string) => unknown }) => (await (r.set('X-Sociedad', soc) as Promise<R>)) as R;
let bbva: string;
let galicia: string;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
  const cs = (await S(a.get('/api/caja/cuentas'))).body as { id: string; nombre: string }[];
  bbva = cs.find((c) => c.nombre === 'BBVA')!.id;
  galicia = cs.find((c) => c.nombre === 'Galicia')!.id;
});
afterAll(async () => app?.close());
const saldo = async (nombre: string) => Number((await S(a.get('/api/caja/cuentas'))).body.find((c: { nombre: string }) => c.nombre === nombre).saldo);

describe('fondos de inversión', () => {
  let fondo: string;
  it('alta de fondo con su cuenta de inversión', async () => {
    const r = await S(a.post('/api/caja/fondos', { nombre: 'FIMA Premium', administradora: 'Galicia Asset Management' }));
    expect(r.status).toBe(201);
    fondo = r.body.id;
    expect(await saldo('FIMA Premium')).toBe(0);
  });
  it('suscripción y rescate mueven el banco y el fondo, sin tocar el resultado', async () => {
    expect((await a.post(`/api/caja/fondos/${fondo}/operaciones`, { tipo: 'suscripcion', fecha: '2026-11-02', importe: 40000000, cuotapartes: 1000, cuentaBancoId: galicia })).status).toBe(201);
    expect((await a.post(`/api/caja/fondos/${fondo}/operaciones`, { tipo: 'rescate', fecha: '2026-11-20', importe: 2100000, cuotapartes: 50, cuentaBancoId: galicia })).status).toBe(201);
    expect((await a.post(`/api/caja/fondos/${fondo}/operaciones`, { tipo: 'rescate', fecha: '2026-11-21', importe: 1, cuotapartes: 5000, cuentaBancoId: galicia })).status).toBe(400);
    expect(await saldo('Galicia')).toBe(-37900000);
    expect(await saldo('FIMA Premium')).toBe(37900000);
    const e = await S(a.get('/api/gestion/eerr?anio=2026'));
    expect(e.body.resultado.total).toBe(0);
  });
  it('con el valor de la cuotaparte calcula valor actual y ganancia', async () => {
    expect((await a.post(`/api/caja/fondos/${fondo}/valores`, { fecha: '2026-12-09', valorCuotaparte: 43000 })).status).toBe(201);
    const f = (await S(a.get('/api/caja/fondos'))).body[0];
    expect(f).toMatchObject({ cuotapartes: '950', valorActual: '40850000.00', ganancia: '2950000.00' });
  });
  it('la tenencia inicial de un fondo no mueve bancos y fija el saldo de la cuenta del fondo', async () => {
    const r = await S(a.post('/api/caja/fondos', { nombre: 'FBA Renta Pesos', administradora: 'BBVA Asset Management' }));
    const id = r.body.id;
    const antes = await saldo('Galicia');
    expect((await a.post(`/api/caja/fondos/${id}/operaciones`, { tipo: 'saldo_inicial', fecha: '2026-11-30', importe: 66532237.83, cuotapartes: 327375.01 })).status).toBe(201);
    expect(await saldo('Galicia')).toBe(antes);
    expect(await saldo('FBA Renta Pesos')).toBe(66532237.83);
    const f = (await S(a.get('/api/caja/fondos'))).body.find((x: { id: string }) => x.id === id);
    // La cuotaparte se guarda con 6 decimales: el valor puede diferir en centavos del extracto
    expect(f.cuotapartes).toBe('327375.01');
    expect(Math.abs(Number(f.valorActual) - 66532237.83)).toBeLessThan(1);
    expect(Math.abs(Number(f.ganancia))).toBeLessThan(1);
    // Va una sola vez y antes de cualquier operación
    expect((await a.post(`/api/caja/fondos/${id}/operaciones`, { tipo: 'saldo_inicial', fecha: '2026-11-30', importe: 1, cuotapartes: 1 })).status).toBe(400);
  });
});

describe('cheques', () => {
  let ch: string;
  it('un cheque recibido se deposita y al acreditarse entra al banco', async () => {
    const r = await S(a.post('/api/caja/cheques', { tipo: 'recibido', numero: '12345678', banco: 'Santander', librador: 'Urbano Express', cuitLibrador: '30-11111111-1', importe: 5000000, fechaEmision: '2026-12-01', fechaPago: '2026-12-15' }));
    expect(r.status).toBe(201);
    expect(r.body.estado).toBe('en_cartera');
    ch = r.body.id;
    expect((await a.post(`/api/caja/cheques/${ch}/depositar`, {})).status).toBe(400); // falta el banco
    const d = await a.post(`/api/caja/cheques/${ch}/depositar`, { cuentaTesoreriaId: bbva, fecha: '2026-12-15' });
    expect(d.body).toMatchObject({ estado: 'depositado', fechaDeposito: '2026-12-15' });
    expect(await saldo('BBVA')).toBe(0);
    await a.post(`/api/caja/cheques/${ch}/acreditar`, { fecha: '2026-12-16' });
    expect(await saldo('BBVA')).toBe(5000000);
  });
  it('el rechazo de un acreditado revierte el movimiento y no se puede volver a depositar', async () => {
    expect((await a.post(`/api/caja/cheques/${ch}/rechazar`, { nota: 'sin fondos' })).body.estado).toBe('rechazado');
    expect(await saldo('BBVA')).toBe(0);
    expect((await a.post(`/api/caja/cheques/${ch}/depositar`, { cuentaTesoreriaId: bbva })).status).toBe(400);
  });
  it('un cheque emitido sale del banco al debitarse', async () => {
    const r = await S(a.post('/api/caja/cheques', { tipo: 'emitido', numero: '0001', beneficiario: 'Alquiler', importe: 2866046.5, fechaEmision: '2026-12-01', fechaPago: '2026-12-10', cuentaTesoreriaId: bbva }));
    expect((await a.post(`/api/caja/cheques/${r.body.id}/debitar`, { fecha: '2026-12-10' })).body.estado).toBe('debitado');
    expect(await saldo('BBVA')).toBe(-2866046.5);
  });
});
