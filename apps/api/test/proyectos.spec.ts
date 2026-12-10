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
  for (const nombre of ['ACTIS NEUEN IVAN', 'LUNA MAXIMILIANO']) {
    const e = await S(a.post('/api/rrhh/empleados', { nombre, fechaIngreso: '2024-01-01' }));
    await S(a.post(`/api/rrhh/empleados/${e.body.id}/sueldos`, { vigenteDesde: '2026-01-01', bruto: 1494000 }));
  }
});
afterAll(async () => app?.close());

describe('proyectos y horas', () => {
  it('importa el reporte: crea proyectos, empareja personas y avisa a quién no encontró', async () => {
    const r = await S(a.post('/api/proyectos/importar', {
      contratadas: [{ periodo: '2026-08', proyecto: 'Claro - DA - SmartWifi', cliente: 'Claro', unidad: 'Data Analytics', horas: 200 }],
      entregadas: [
        { periodo: '2026-08', recurso: 'Neuen Actis', proyecto: 'Claro - DA - SmartWifi', cliente: 'Claro', unidad: 'Data Analytics', tipo: 'Cliente', horas: 100 },
        { periodo: '2026-08', recurso: 'Neuen Actis', proyecto: 'Claro - DA - SmartWifi', tipo: 'Cliente', horas: 15 },
        { periodo: '2026-08', recurso: 'Maximiliano Luna', proyecto: 'I+D', cliente: 'Octupus', unidad: 'Definir', tipo: 'I+D', horas: 160 },
        { periodo: '2026-08', recurso: 'Juliana (PM)', proyecto: 'I+D', tipo: 'I+D', horas: 20 },
      ],
      capacidad: [{ periodo: '2026-08', recurso: 'Neuen Actis', unidad: 'Data Analytics', tipo: 'Cliente', horas: 160 }, { periodo: '2026-08', recurso: 'Maximiliano Luna', unidad: 'Automation', tipo: 'I+D', horas: 120 }],
    }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ proyectosNuevos: 2, horas: 2, contratadas: 1, capacidad: 2, sinLegajo: ['Juliana (PM)'] });
  });

  it('el tablero del mes muestra cobertura del contrato y ocupación', async () => {
    const t = await S(a.get('/api/proyectos/tablero?periodo=2026-08'));
    const claro = t.body.proyectos.find((p: { codigo: string }) => p.codigo === 'Claro - DA - SmartWifi');
    expect(claro).toMatchObject({ contratadas: 200, entregadas: 115, estado: 'debajo', tipo: 'cliente' });
    const luna = t.body.personas.find((p: { nombre: string }) => p.nombre === 'LUNA MAXIMILIANO');
    expect(luna).toMatchObject({ capacidad: 120, entregadas: 160, aClientes: 0, sobrecargada: true });
  });

  it('cargar y borrar horas a mano', async () => {
    const t = await S(a.get('/api/proyectos/tablero?periodo=2026-08'));
    const claro = t.body.proyectos.find((p: { codigo: string }) => p.codigo === 'Claro - DA - SmartWifi');
    const neuen = t.body.personas.find((p: { nombre: string }) => p.nombre.startsWith('ACTIS'));
    expect((await S(a.put('/api/proyectos/horas', { empleadoId: neuen.id, proyectoId: claro.id, periodo: '2026-08', horas: 180 }))).status).toBe(200);
    const t2 = await S(a.get('/api/proyectos/tablero?periodo=2026-08'));
    expect(t2.body.proyectos.find((p: { id: string }) => p.id === claro.id)).toMatchObject({ entregadas: 180, estado: 'en_linea' });
  });

  it('margen real: costo hora del sueldo vigente', async () => {
    const m = await S(a.get('/api/proyectos/margen?desde=2026-08&hasta=2026-08'));
    expect(m.status).toBe(200);
    const claro = m.body.find((p: { codigo: string }) => p.codigo === 'Claro - DA - SmartWifi');
    expect(claro.horas).toBe(180);
    expect(claro.costo).toBeGreaterThan(0);
    expect(claro.ingresos).toBe(0); // todavía sin servicio vinculado
  });
});
