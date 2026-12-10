import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let lectora: Agente;
let soc: string;
type R = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const S = async (r: { set: (k: string, v: string) => unknown }) => (await (r.set('X-Sociedad', soc) as Promise<R>)) as R;

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
  const roles = (await a.get('/api/roles')).body as { id: string; nombre: string }[];
  const r = await a.post('/api/usuarios', { email: 'lectora@octupus.test', nombre: 'Ana Lectora', asignaciones: [{ rolId: roles.find((x) => x.nombre === 'Solo lectura')!.id, sociedadId: null }] });
  lectora = agente(app);
  await primerIngreso(lectora, 'lectora@octupus.test', r.body.claveTemporal);
});
afterAll(async () => app?.close());

describe('recursos humanos', () => {
  let isla: string;

  it('importa el payroll: crea legajos y arma el historial de sueldos sin repetir meses iguales', async () => {
    const filas = [
      { nombre: 'ISLA  CARLOS', fechaIngreso: '2021-09-06', periodo: '2026-01', bruto: 3500000 },
      { nombre: 'ISLA CARLOS', fechaIngreso: '2021-09-06', periodo: '2026-02', bruto: 4500000 },
      { nombre: 'ISLA CARLOS', fechaIngreso: '2021-09-06', periodo: '2026-03', bruto: 4500000 },
      { nombre: 'MARTIN TOMAS', fechaIngreso: '2025-10-13', periodo: '2026-03', bruto: 2600000 },
    ];
    const r = await S(a.post('/api/rrhh/importar', { filas }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ empleadosNuevos: 2, sueldosCargados: 3, ultimoPeriodo: '2026-03', ausentesUltimoMes: [] });
    const r2 = await S(a.post('/api/rrhh/importar', { filas }));
    expect(r2.body).toMatchObject({ empleadosNuevos: 0, sueldosCargados: 0 });
    const es = await S(a.get('/api/rrhh/empleados'));
    isla = es.body.find((e: { nombre: string }) => e.nombre === 'ISLA CARLOS').id;
    expect(es.body.find((e: { id: string }) => e.id === isla).sueldoVigente).toBe('4500000.00');
  });

  it('sin el permiso de sueldos no se ve ningún importe ni se puede importar', async () => {
    const es = await S(lectora.get('/api/rrhh/empleados'));
    expect(es.status).toBe(200);
    expect(es.body.length).toBe(2);
    expect(JSON.stringify(es.body)).not.toContain('4500000');
    expect((await lectora.get(`/api/rrhh/empleados/${isla}/sueldos`)).status).toBe(403);
    const nov = await S(lectora.get('/api/rrhh/novedades/2026-03'));
    expect(nov.body.verSueldos).toBe(false);
    expect(JSON.stringify(nov.body)).not.toContain('sueldoBasico');
  });

  it('valida el CUIL y edita el legajo', async () => {
    expect((await a.patch(`/api/rrhh/empleados/${isla}`, { cuil: '20-12345678-5' })).status).toBe(400);
    expect((await a.patch(`/api/rrhh/empleados/${isla}`, { cuil: '20-12345678-6', puesto: 'Desarrollador' })).status).toBe(200);
  });

  it('licencias: no se superponen, se aprueban y descuentan del saldo de vacaciones', async () => {
    const l = await a.post('/api/rrhh/licencias', { empleadoId: isla, tipo: 'vacaciones', desde: '2026-03-02', hasta: '2026-03-11', anio: 2025 });
    expect(l.status).toBe(201);
    expect((await a.post('/api/rrhh/licencias', { empleadoId: isla, tipo: 'enfermedad', desde: '2026-03-10', hasta: '2026-03-12' })).status).toBe(400);
    expect((await lectora.post(`/api/rrhh/licencias/${l.body.id}/aprobar`)).status).toBe(403);
    expect((await a.post(`/api/rrhh/licencias/${l.body.id}/aprobar`)).body.estado).toBe('aprobada');
    const v = await S(a.get('/api/rrhh/vacaciones?anio=2025'));
    expect(v.body.find((x: { empleadoId: string }) => x.empleadoId === isla)).toMatchObject({ corresponde: 14, tomados: 10, saldo: 4 });
  });

  it('novedades del mes: trae licencias, sueldo y cambios; se cargan y al cerrar no se modifican', async () => {
    const r = await S(a.get('/api/rrhh/novedades/2026-03'));
    const fila = r.body.filas.find((f: { empleadoId: string }) => f.empleadoId === isla);
    expect(fila).toMatchObject({ sueldoBasico: '4500000.00', cuil: '20-12345678-6', cambioSueldo: null });
    expect(fila.licencias).toEqual([{ tipo: 'vacaciones', desde: '2026-03-02', hasta: '2026-03-11', dias: 10 }]);
    expect(r.body.filas.find((f: { empleado: string }) => f.empleado === 'MARTIN TOMAS').cambioSueldo).toMatchObject({ bruto: '2600000.00' });
    expect((await a.put(`/api/rrhh/novedades/2026-03/${isla}`, { horasExtra50: 6, bonos: 250000, observaciones: 'Bono por proyecto' })).status).toBe(200);
    expect((await S(a.post('/api/rrhh/novedades/2026-03/cerrar'))).body.cerrado).toBe(true);
    expect((await a.put(`/api/rrhh/novedades/2026-03/${isla}`, { horasExtra50: 8 })).status).toBe(400);
    const r2 = await S(a.get('/api/rrhh/novedades/2026-03'));
    expect(r2.body.cerrado).toBe(true);
    expect(r2.body.filas.find((f: { empleadoId: string }) => f.empleadoId === isla).novedad).toMatchObject({ horasExtra50: '6.00', bonos: '250000.00' });
  });
});
