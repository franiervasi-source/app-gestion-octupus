import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
type R = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const S = async (r: { set: (k: string, v: string) => unknown }) => (await (r.set('X-Sociedad', soc) as Promise<R>)) as R;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
});
afterAll(async () => app?.close());

describe('comercial', () => {
  let op: string;
  let prop: string;
  let senior: { id: string; costoHora: string };

  it('la matriz de costos trae los perfiles del Excel con su costo hora', async () => {
    const r = await a.get('/api/comercial/perfiles');
    expect(r.status).toBe(200);
    senior = r.body.find((p: { nombre: string }) => p.nombre === 'Consultor Senior');
    expect(senior.costoHora).toBe('69828.72');
  });

  it('crea una oportunidad de un prospecto; perderla exige motivo', async () => {
    expect((await S(a.post('/api/comercial/oportunidades', { nombre: 'Sin cliente' }))).status).toBe(400);
    const r = await S(a.post('/api/comercial/oportunidades', { prospecto: 'Banco Patagonia', nombre: 'Automatización de conciliaciones', etapa: 'calificada', moneda: 'USD', montoMensual: 5000, meses: 12, inicioEstimado: '2027-03-01' }));
    expect(r.status).toBe(201);
    op = r.body.id;
    expect((await a.patch(`/api/comercial/oportunidades/${op}`, { etapa: 'perdida' })).status).toBe(400);
    const l = await S(a.get('/api/comercial/oportunidades'));
    expect(l.body[0]).toMatchObject({ cliente: 'Banco Patagonia', probabilidadEfectiva: 0.25, valorTotal: '60000.00' });
  });

  it('propuesta: costo hora en dólares, precio con margen y EERR del deal', async () => {
    const r = await a.post(`/api/comercial/oportunidades/${op}/propuestas`, {
      moneda: 'USD', tipoCambio: 1520, margenObjetivo: 0.55,
      lineas: [
        { tipo: 'servicios', descripcion: 'Consultor Senior', perfilId: senior.id, cantidad: 1, horas: 160 },
        { tipo: 'suscripcion', descripcion: 'Oction+ 12 meses', cantidad: 12, costoUnitario: 300, precioUnitario: 500 },
      ],
    });
    expect(r.status).toBe(201);
    prop = r.body.id;
    const c = await a.get(`/api/comercial/propuestas/${prop}`);
    expect(c.body.lineas[0].costoUnitario).toBe('45.9399');
    expect(Number(c.body.lineas[0].precio)).toBeCloseTo((45.9399 * 160) / 0.45, 0);
    expect(c.body.eerr.ventasPorTipo.suscripcion).toBe('6000.00');
    expect(c.body.eerr.margenPorcentaje).toBeGreaterThan(0.4);
    const prev = await a.post('/api/comercial/calcular', { moneda: 'USD', tipoCambio: 1520, margenObjetivo: 0.6, lineas: [{ tipo: 'servicios', descripcion: 'x', perfilId: senior.id, cantidad: 1, horas: 10 }] });
    expect(Number(prev.body.eerr.ventas)).toBeCloseTo((45.9399 * 10) / 0.4, 1);
  });

  it('nueva versión copia las líneas; una enviada no se puede editar', async () => {
    const v2 = await a.post(`/api/comercial/oportunidades/${op}/propuestas`, { moneda: 'USD', tipoCambio: 1520 });
    expect(v2.body.version).toBe(2);
    expect((await a.get(`/api/comercial/propuestas/${v2.body.id}`)).body.lineas).toHaveLength(2);
    await a.post(`/api/comercial/propuestas/${prop}/estado`, { estado: 'enviada' });
    expect((await a.put(`/api/comercial/propuestas/${prop}`, { moneda: 'USD', lineas: [] })).status).toBe(400);
    expect((await S(a.get('/api/comercial/oportunidades'))).body[0].etapa).toBe('propuesta');
  });

  it('pipeline y forecast ponderado', async () => {
    const p = await S(a.get('/api/comercial/pipeline'));
    expect(p.body.propuesta.USD).toMatchObject({ cantidad: 1, total: 60000, ponderado: 30000 });
    const f = await S(a.get('/api/comercial/forecast'));
    expect(f.body[0].meses[0]).toMatchObject({ mes: '2027-03', total: '5000.00', ponderado: '2500.00' });
  });

  it('aceptar una versión gana el deal y rechaza las otras abiertas', async () => {
    expect((await a.post(`/api/comercial/oportunidades/${op}/pasar-a-facturacion`, {})).status).toBe(400);
    await a.post(`/api/comercial/propuestas/${prop}/estado`, { estado: 'aceptada' });
    const o = (await S(a.get('/api/comercial/oportunidades'))).body[0];
    expect(o).toMatchObject({ etapa: 'ganada', montoMensual: '500.00' });
    expect(o.propuestas.map((p: { estado: string }) => p.estado)).toEqual(['rechazada', 'aceptada']);
    expect((await a.post(`/api/comercial/propuestas/${prop}/estado`, { estado: 'rechazada' })).status).toBe(400);
  });

  it('pasa al plan de facturación: cliente nuevo, cuota mensual y la implementación en el primer mes', async () => {
    const r = await a.post(`/api/comercial/oportunidades/${op}/pasar-a-facturacion`, {});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ clienteNuevo: true, cuotasCreadas: 13 });
    const t = await S(a.get('/api/ventas/tablero'));
    const cuotas = t.body.cuotas.filter((q: { cliente: string }) => q.cliente === 'Banco Patagonia');
    expect(cuotas).toHaveLength(13);
    const marzo = cuotas.filter((q: { periodo: string }) => q.periodo === '2027-03-01').map((q: { total: string }) => q.total);
    expect(marzo).toContain('605.00');
    expect((await a.post(`/api/comercial/oportunidades/${op}/pasar-a-facturacion`, {})).body.cuotasCreadas).toBe(0);
  });

  it('matriz: una vigencia nueva no pisa la anterior y la misma fecha se corrige', async () => {
    const base = { nombre: 'Consultor Senior', salario: 8000000, porcentajeCostoCompania: 0.5, adicionalRRHH: 100000, horasMes: 151.8, moneda: 'ARS' };
    expect((await a.post('/api/comercial/perfiles', { ...base, vigenteDesde: '2026-12-01' })).status).toBe(201);
    expect((await a.post('/api/comercial/perfiles', { ...base, salario: 8100000, vigenteDesde: '2026-12-01' })).status).toBe(201);
    const todos = (await a.get('/api/comercial/perfiles?todos=si')).body.filter((p: { nombre: string }) => p.nombre === 'Consultor Senior');
    expect(todos).toHaveLength(2);
    expect(todos[0]).toMatchObject({ vigenteDesde: '2026-12-01', salario: '8100000.00' });
  });

  it('sin sociedad elegida no lista oportunidades', async () => {
    expect((await a.get('/api/comercial/oportunidades')).status).toBe(400);
  });
});
