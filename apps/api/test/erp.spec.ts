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

const l = (fecha: string, asiento: number, cuenta: string, descripcion: string, debe: number, haber: number, concepto = 'Factura A') => ({ fecha, asiento, cuenta, descripcion, debe, haber, concepto, tipo: 'Ventas' });
const diario = [
  l('2026-01-01', 1, '332', 'Resultado del Ejercicio', 0, 500, 'Asiento de Apertura'),
  l('2026-01-01', 1, '1120', 'Banco Frances', 500, 0, 'Asiento de Apertura'),
  l('2026-01-15', 2, '1131', 'Deudores por Ventas', 1210000, 0),
  l('2026-01-15', 2, '411', 'Ventas', 0, 1000000),
  l('2026-01-15', 2, '21311', 'IVA Débito Fiscal', 0, 210000),
  l('2026-01-31', 3, '5111', 'Sueldos Directos', 600000, 0, 'Liquidación'),
  l('2026-01-31', 3, '1120', 'Banco Frances', 0, 600000, 'Liquidación'),
  l('2026-02-10', 4, '52511', 'Mantenimiento de Cuenta', 12500, 0, 'Débito'),
  l('2026-02-10', 4, '1120', 'Banco Frances', 0, 12500, 'Débito'),
];

describe('contabilidad del ERP', () => {
  it('rechaza un diario que no cuadra', async () => {
    const r = await conSoc(a.post('/api/erp/diario', { lineas: diario.slice(0, 3) }));
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toMatch(/no cuadra/);
  });

  it('importa el diario, arma el plan de cuentas con su agrupación y al reimportar reemplaza el período', async () => {
    const r = await conSoc(a.post('/api/erp/diario', { archivo: 'Libro_Diario.xlsx', lineas: diario }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ desde: '2026-01-01', hasta: '2026-02-10', lineas: 9, reemplazadas: 0, cuentasNuevas: 7 });
    const r2 = await conSoc(a.post('/api/erp/diario', { lineas: diario }));
    expect(r2.body).toMatchObject({ lineas: 9, reemplazadas: 9, cuentasNuevas: 0 });
    const cuentas = (await conSoc(a.get('/api/erp/cuentas'))).body as { codigo: string; tipo: string; categoria: string | null }[];
    expect(cuentas.find((c) => c.codigo === '411')).toMatchObject({ tipo: 'ingreso', categoria: 'Ingresos' });
    expect(cuentas.find((c) => c.codigo === '5111')).toMatchObject({ tipo: 'egreso', categoria: 'RRHH' });
    expect(cuentas.find((c) => c.codigo === '1120')).toMatchObject({ tipo: 'activo', categoria: null });
    expect((await conSoc(a.get('/api/erp/importaciones'))).body).toHaveLength(2);
  });

  it('el EERR contable sale del diario, sin el asiento de apertura, en pesos y en dólares', async () => {
    const e = (await conSoc(a.get('/api/gestion/eerr?anio=2026&fuente=erp'))).body;
    expect(e).toMatchObject({ fuente: 'erp', moneda: 'ARS', datosHasta: '2026-02-10' });
    expect(e.ingresos.meses.slice(0, 2)).toEqual([1000000, 0]);
    expect(e.resultado.meses.slice(0, 2)).toEqual([400000, -12500]);
    expect(e.resultado.total).toBe(387500);
    const usd = (await conSoc(a.get('/api/gestion/eerr?anio=2026&fuente=erp&moneda=USD'))).body;
    expect(usd.resultado.meses.slice(0, 2)).toEqual([400, -10]);
  });

  it('cambiar la agrupación de una cuenta mueve el renglón en el EERR', async () => {
    const c = ((await conSoc(a.get('/api/erp/cuentas'))).body as { id: string; codigo: string }[]).find((x) => x.codigo === '52511')!;
    const r = await conSoc(a.patch(`/api/erp/cuentas/${c.id}`, { categoria: 'Resultados financieros', subcategoria: 'Gastos bancarios' }));
    expect(r.status).toBe(200);
    const e = (await conSoc(a.get('/api/gestion/eerr?anio=2026&fuente=erp'))).body;
    expect(e.filas.find((f: { subcategoria: string }) => f.subcategoria === 'Gastos bancarios')).toMatchObject({ categoria: 'Resultados financieros', total: -12500 });
  });

  it('importa los libros IVA y los resume por mes', async () => {
    const fila = { fecha: '2026-01-15', comprobante: 'FC', letra: 'A', numero: 600000181, razonSocial: 'URBANO EXPRESS', condicionIva: 'R.I', cuit: '30-70828643-1', gravado: 1000000, noGravado: 0, iva: 210000, retIva: 0, percIva: 0, otros: 0, total: 1210000 };
    const r = await conSoc(a.post('/api/erp/iva', { libro: 'ventas', filas: [fila, { ...fila, numero: 600000182 }] }));
    expect(r.body).toMatchObject({ filas: 2, total: '2420000.00' });
    const iva = (await conSoc(a.get('/api/erp/iva?libro=ventas&anio=2026'))).body;
    expect(iva.meses[0]).toMatchObject({ comprobantes: 2, gravado: 2000000, iva: 420000 });
    expect(iva.filas[0].numero).toBe('600000181');
  });
});
