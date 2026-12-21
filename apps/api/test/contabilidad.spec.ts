import type { INestApplication } from '@nestjs/common';
import { Client } from 'pg';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
type Cuenta = { id: string; codigo: string; imputable: boolean };
let plan: Cuenta[];
const id = (codigo: string) => plan.find((c) => c.codigo === codigo)!.id;
const S = (r: { set: (k: string, v: string) => unknown }) => r.set('X-Sociedad', soc) as never;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
});
afterAll(async () => app?.close());

describe('contabilidad', () => {
  it('sin sociedad elegida pide elegirla', async () => {
    const r = await a.get('/api/contabilidad/cuentas');
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toContain('Elegí una sociedad');
  });

  it('la sociedad argentina arranca con el plan de cuentas base y las cuentas automáticas', async () => {
    const r = await S(a.get('/api/contabilidad/cuentas'));
    plan = (r as unknown as { body: Cuenta[] }).body;
    expect(plan.length).toBeGreaterThan(80);
    expect(plan.find((c) => c.codigo === '1.1')!.imputable).toBe(false);
    const auto = (await S(a.get('/api/contabilidad/cuentas-automaticas'))) as unknown as { body: { cuentaId: string | null }[] };
    expect(auto.body.every((x) => x.cuentaId)).toBe(true);
  });

  it('asiento manual: valida balance y cuentas imputables, y numera correlativo', async () => {
    const mal = await S(a.post('/api/contabilidad/asientos', { fecha: hoy, descripcion: 'Aporte', lineas: [{ cuentaId: id('1.1.01.10'), debe: 100 }, { cuentaId: id('3.1.02'), haber: 90 }] }));
    expect((mal as unknown as { status: number }).status).toBe(400);
    const rubro = await S(a.post('/api/contabilidad/asientos', { fecha: hoy, descripcion: 'Aporte', lineas: [{ cuentaId: id('1.1'), debe: 100 }, { cuentaId: id('3.1.02'), haber: 100 }] }));
    expect((rubro as unknown as { body: { mensaje: string } }).body.mensaje).toContain('no recibe asientos');
    const ok = (await S(a.post('/api/contabilidad/asientos', { fecha: hoy, descripcion: 'Aporte irrevocable de accionistas', lineas: [{ cuentaId: id('1.1.01.10'), debe: 100000000 }, { cuentaId: id('3.1.02'), haber: 100000000 }] }))) as unknown as { status: number; body: { numero: number } };
    expect(ok.status).toBe(201);
    expect(ok.body.numero).toBe(1);
  });

  it('facturar y cobrar en ventas genera los asientos solos', async () => {
    const cli = await a.post('/api/ventas/clientes', { sociedadId: soc, nombre: 'Edenor', identificacionFiscal: '30-65511620-2' });
    const fc = await a.post('/api/ventas/comprobantes', { clienteId: cli.body.id, tipo: 'FC', letra: 'A', numero: '0007-00000262', fecha: hoy, moneda: 'USD', tipoCambio: 1500, neto: 5500, iva: 1155 });
    expect(fc.status).toBe(201);
    const cob = await a.post('/api/ventas/cobros', { clienteId: cli.body.id, numero: 'R-9', fecha: hoy, recibido: 9800000, retIva: 100000, retGanancias: 82500, aplicaciones: [{ comprobanteId: fc.body.id, importe: 9982500 }] });
    expect(cob.status).toBe(201);
    const d = (await S(a.get(`/api/contabilidad/diario?desde=${hoy}&hasta=${hoy}`))) as unknown as { body: { numero: number; origen: string; lineas: { codigo: string; debe: string; haber: string }[] }[] };
    expect(d.body.map((x) => x.origen)).toEqual(['manual', 'comprobante', 'cobro']);
    const asFc = d.body[1];
    expect(asFc.lineas).toEqual([
      expect.objectContaining({ codigo: '1.1.02.01', debe: '9982500.00' }),
      expect.objectContaining({ codigo: '4.1.01', haber: '8250000.00' }),
      expect.objectContaining({ codigo: '2.1.03.01', haber: '1732500.00' }),
    ]);
    const deudores = (await a.get(`/api/contabilidad/mayor/${id('1.1.02.01')}`)) as unknown as { body: { saldoFinal: string } };
    expect(deudores.body.saldoFinal).toBe('0.00');
  });

  it('anular la factura genera el contraasiento y el balance sigue cuadrando', async () => {
    const comps = await a.get('/api/ventas/comprobantes');
    expect((await a.post(`/api/ventas/comprobantes/${comps.body[0].id}/anular`)).status).toBe(201);
    const d = (await S(a.get('/api/contabilidad/diario'))) as unknown as { body: { origen: string; anulado: boolean }[] };
    expect(d.body.at(-1)!.origen).toBe('anulacion');
    expect(d.body.find((x) => x.origen === 'comprobante')!.anulado).toBe(true);
    const ss = (await S(a.get('/api/contabilidad/sumas-y-saldos'))) as unknown as { body: { debe: string; haber: string; saldoDeudor: string; saldoAcreedor: string }[] };
    const t = (k: 'debe' | 'haber' | 'saldoDeudor' | 'saldoAcreedor') => ss.body.reduce((x, f) => x + Number(f[k]), 0);
    expect(t('debe')).toBeCloseTo(t('haber'), 2);
    expect(t('saldoDeudor')).toBeCloseTo(t('saldoAcreedor'), 2);
  });

  it('las líneas de un asiento no se pueden modificar ni borrar en la base', async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await expect(c.query('delete from asientos_lineas')).rejects.toThrow(/contraasiento/);
    await c.end();
  });

  it('IVA ventas muestra los comprobantes vigentes en pesos', async () => {
    const r = (await S(a.get('/api/contabilidad/iva-ventas'))) as unknown as { body: unknown[] };
    expect(r.body).toHaveLength(0); // la única factura fue anulada
  });

  it('con la contabilidad cerrada no se registran asientos anteriores', async () => {
    expect(((await S(a.put('/api/contabilidad/cierre', { cerradoHasta: hoy }))) as unknown as { status: number }).status).toBe(200);
    const r = (await S(a.post('/api/contabilidad/asientos', { fecha: hoy, descripcion: 'Tarde', lineas: [{ cuentaId: id('1.1.01.10'), debe: 1 }, { cuentaId: id('3.1.02'), haber: 1 }] }))) as unknown as { status: number; body: { mensaje: string } };
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toContain('cerrada');
  });
});

describe('cobros con cuenta de tesorería', () => {
  it('el cobro va a la cuenta contable del banco elegido', async () => {
    // La contabilidad quedó cerrada hasta hoy en las pruebas anteriores
    const manana = new Date(Date.now() + 21 * 3600_000).toISOString().slice(0, 10);
    const cli = (await a.post('/api/ventas/clientes', { sociedadId: soc, nombre: 'Claro', identificacionFiscal: '30-66328849-7' })).body;
    const r = await a.post('/api/ventas/comprobantes', { clienteId: cli.id, tipo: 'FC', letra: 'A', numero: '0006-00000180', fecha: manana, moneda: 'ARS', neto: 1000, iva: 210 });
    expect([r.status, r.body.mensaje]).toEqual([201, undefined]);
    const fc = r.body;
    const banco = plan.find((c) => c.imputable && c.codigo.startsWith('1.1.01') && c.codigo !== '1.1.01.10')!;
    const bbva = (await S(a.post('/api/caja/cuentas', { nombre: 'BBVA cobros', cuentaContableId: banco.id }))) as unknown as { body: { id: string } };
    const otra = await a.post('/api/ventas/cobros', { clienteId: cli.id, fecha: manana, recibido: 1210, cuentaTesoreriaId: '00000000-0000-4000-8000-000000000000', aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
    expect(otra.status).toBe(400);
    const cob = await a.post('/api/ventas/cobros', { clienteId: cli.id, fecha: manana, recibido: 1210, cuentaTesoreriaId: bbva.body.id, aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
    expect(cob.status).toBe(201);
    expect(cob.body.cuenta).toBe('BBVA cobros');
    const d = (await S(a.get(`/api/contabilidad/diario?desde=${manana}&hasta=${manana}`))) as unknown as { body: { origen: string; lineas: { codigo: string; debe: string }[] }[] };
    expect(d.body.at(-1)!.lineas[0]).toMatchObject({ codigo: banco.codigo, debe: '1210.00' });
  });
});

describe('cierre del ejercicio como APPLYSYS (opción B)', () => {
  const anio = Number(hoy.slice(0, 4));
  type Fila = { codigo: string; saldoDeudor: string; saldoAcreedor: string };
  const saldos = async (desde: string, hasta: string) => {
    const r = (await S(a.get(`/api/contabilidad/sumas-y-saldos?desde=${desde}&hasta=${hasta}`))) as unknown as { body: Fila[] };
    return Object.fromEntries(r.body.map((f) => [f.codigo, `${f.saldoDeudor}/${f.saldoAcreedor}`]));
  };

  it('cierra al 31/12 y reabre al 01/01 todas las cuentas, también las de resultado', async () => {
    await S(a.put('/api/contabilidad/cierre', { cerradoHasta: `${anio}-01-01` }));
    const antes = await saldos('2000-01-01', `${anio}-12-31`);
    const r = (await S(a.post('/api/contabilidad/cierre-ejercicio', { ejercicio: anio }))) as unknown as { status: number; body: { cierre: { fecha: string; lineas: number }; apertura: { fecha: string; lineas: number; numero: number }; cerradoHasta: string } };
    expect(r.status).toBe(201);
    expect(r.body.cierre.fecha).toBe(`${anio}-12-31`);
    expect(r.body.apertura).toMatchObject({ fecha: `${anio + 1}-01-01`, numero: 1 });
    expect(r.body.apertura.lineas).toBe(r.body.cierre.lineas);
    expect(r.body.cerradoHasta).toBe(`${anio}-12-31`);
    // Sumas y saldos del año sin el asiento de cierre, y la apertura trae los mismos saldos (con ventas y gastos)
    expect(await saldos('2000-01-01', `${anio}-12-31`)).toEqual(antes);
    const apertura = await saldos(`${anio + 1}-01-01`, `${anio + 1}-01-01`);
    expect(apertura).toEqual(antes);
    expect(Object.keys(apertura).some((c) => c.startsWith('4'))).toBe(true);
    const d = (await S(a.get(`/api/contabilidad/diario?desde=${anio}-12-31&hasta=${anio + 1}-01-01`))) as unknown as { body: { origen: string; descripcion: string }[] };
    expect(d.body.map((x) => x.origen)).toEqual(['cierre', 'apertura']);
  });

  it('no se cierra dos veces ni entran asientos del año cerrado', async () => {
    const otra = (await S(a.post('/api/contabilidad/cierre-ejercicio', { ejercicio: anio }))) as unknown as { status: number; body: { mensaje: string } };
    expect(otra.status).toBe(400);
    expect(otra.body.mensaje).toContain('ya está cerrado');
    const tarde = (await S(a.post('/api/contabilidad/asientos', { fecha: `${anio}-12-31`, descripcion: 'Tarde', lineas: [{ cuentaId: id('1.1.01.10'), debe: 1 }, { cuentaId: id('3.1.02'), haber: 1 }] }))) as unknown as { status: number };
    expect(tarde.status).toBe(400);
  });

  it('se puede deshacer mientras el ejercicio nuevo no tenga otros asientos', async () => {
    const r = (await S(a.post('/api/contabilidad/reabrir-ejercicio', { ejercicio: anio }))) as unknown as { status: number };
    expect(r.status).toBe(201);
    const d = (await S(a.get(`/api/contabilidad/diario?desde=${anio}-12-31&hasta=${anio + 1}-01-01`))) as unknown as { body: unknown[] };
    expect(d.body).toHaveLength(0);
    expect(((await S(a.get('/api/contabilidad/cierre'))) as unknown as { body: { cerradoHasta: string | null } }).body.cerradoHasta).toBeNull();
    // Con un asiento del año nuevo ya no se deshace
    await S(a.post('/api/contabilidad/cierre-ejercicio', { ejercicio: anio }));
    await S(a.post('/api/contabilidad/asientos', { fecha: `${anio + 1}-01-02`, descripcion: 'Aporte', lineas: [{ cuentaId: id('1.1.01.10'), debe: 1 }, { cuentaId: id('3.1.02'), haber: 1 }] }));
    const no = (await S(a.post('/api/contabilidad/reabrir-ejercicio', { ejercicio: anio }))) as unknown as { status: number; body: { mensaje: string } };
    expect(no.status).toBe(400);
    expect(no.body.mensaje).toContain('ya tiene asientos');
  });
});
