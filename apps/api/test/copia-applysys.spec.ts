import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
const S = <T>(r: T) => (r as unknown as { set: (k: string, v: string) => T }).set('X-Sociedad', soc);

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
});
afterAll(async () => app?.close());

// Diario de APPLYSYS: apertura consolidada, una factura de venta, su cobro, una factura de compra y su pago
const l = (fecha: string, asiento: number, cuenta: string, descripcion: string, debe: number, haber: number, tipo: string, concepto: string, comprobante: string | null, numero: string | null, razonSocial: string | null) => ({ fecha, asiento, cuenta, descripcion, debe, haber, tipo, concepto, comprobante, numero, departamento: 'Unico', razonSocial });
const diario = [
  l('2026-01-01', 1, '1131', 'Deudores por Ventas en Pesos', 1000, 0, 'Contable', 'Asiento de Apertura', null, null, null),
  l('2026-01-01', 1, '21111', 'Proveedores', 0, 300, 'Contable', 'Asiento de Apertura', null, null, null),
  l('2026-01-01', 1, '331', 'Resultados Acumulados', 0, 700, 'Contable', 'Asiento de Apertura', null, null, null),
  l('2026-02-02', 5, '1131', 'Deudores por Ventas en Pesos', 1210, 0, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000200', 'EDENOR'),
  l('2026-02-02', 5, '21711', 'Iva Debito Fiscal', 0, 210, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000200', 'EDENOR'),
  l('2026-02-02', 5, '411', 'Ventas', 0, 1000, 'Ventas', 'Factura A Credito', 'Factura Credito', '700000200', 'EDENOR'),
  l('2026-03-01', 9, '1131', 'Deudores por Ventas en Pesos', 0, 2210, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163300', 'EDENOR'),
  l('2026-03-01', 9, '11512', 'Retenc. Imp a las Ganancias', 10, 0, 'Cobranzas', 'Recibo de Cliente', 'Recibo', '163300', 'EDENOR'),
  l('2026-03-01', 9, '1120', 'Banco Frances $ c/c .PIZQUIZ', 2200, 0, 'Cobranzas', 'Recibo de Cliente', 'Trans.Bancaria', null, 'EDENOR'),
  l('2026-03-05', 10, '21111', 'Proveedores', 0, 121, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-03-05', 10, '11411', 'IVA Credito Fiscal', 21, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-03-05', 10, '51612', 'Libreria y Material Oficina', 100, 0, 'Compras', 'Factura A', 'Factura Cpra.', '200004152', 'DALIA, JAVIER RICARDO'),
  l('2026-03-20', 11, '21111', 'Proveedores', 421, 0, 'Pagos', 'Orden de Pago a Proveedor', 'Orden de Pago', '400020999', 'DALIA, JAVIER RICARDO'),
  l('2026-03-20', 11, '1120', 'Banco Frances $ c/c .PIZQUIZ', 0, 421, 'Pagos', 'Orden de Pago a Proveedor', 'Trans.Bancaria', null, 'DALIA, JAVIER RICARDO'),
];
const plan = [
  { codigo: '1', nombre: 'Activo', imputable: false },
  { codigo: '11', nombre: 'Activo Corriente', imputable: false },
  { codigo: '1120', nombre: 'Banco Frances $ c/c .PIZQUIZ', imputable: true },
  { codigo: '1131', nombre: 'Deudores por Ventas en Pesos', imputable: true },
  { codigo: '9999', nombre: 'Cuenta sin movimientos', imputable: true },
];

describe('copia de 2026 desde APPLYSYS', () => {
  it('pide primero el diario de APPLYSYS', async () => {
    expect((await S(a.post('/api/contabilidad/copiar-applysys', {}))).body.mensaje).toMatch(/libro diario de APPLYSYS/);
  });

  it('adopta el plan, copia los asientos y arma los históricos con las mismas cifras', async () => {
    expect((await S(a.post('/api/erp/diario', { archivo: 'Libro_Diario.xlsx', lineas: diario }))).status).toBe(201);
    const r = await S(a.post('/api/contabilidad/copiar-applysys', { plan, saldosIniciales: { clientes: [{ razonSocial: 'EDENOR', importe: 1000 }] }, aPagarHoy: [] }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ asientos: 5, ventas: 2, cobros: 1, compras: 2, pagos: 1, saldoInicialClientesSinAsignar: '0.00' });
    const plan2 = (await S(a.get('/api/contabilidad/cuentas'))).body as { codigo: string; imputable: boolean; activo: boolean }[];
    expect(plan2.find((c) => c.codigo === '1')).toMatchObject({ imputable: false, activo: true });
    expect(plan2.find((c) => c.codigo === '9999')).toMatchObject({ imputable: true, activo: true });
    expect(plan2.filter((c) => c.codigo.includes('.')).every((c) => !c.activo)).toBe(true);
    const ss = (await S(a.get('/api/contabilidad/sumas-y-saldos?desde=2026-01-01&hasta=2026-12-31'))).body as { codigo: string; debe: string; haber: string }[];
    expect(ss.find((f) => f.codigo === '1131')).toMatchObject({ debe: '2210.00', haber: '2210.00' });
  });

  it('las cuentas corrientes dan igual que APPLYSYS y los históricos no generan asientos ni se anulan', async () => {
    const cli = ((await a.get('/api/ventas/clientes')).body as { id: string; nombre: string }[]).find((c) => c.nombre === 'EDENOR')!;
    expect(Number((await a.get(`/api/ventas/cuenta-corriente/${cli.id}`)).body.saldo)).toBeCloseTo(0, 2);
    const prov = ((await S(a.get('/api/compras/proveedores'))).body as { id: string; nombre: string }[]).find((p) => p.nombre.startsWith('DALIA'))!;
    // Con aPagarHoy vacío, el saldo inicial del proveedor es el que deja su cuenta en cero (300 de apertura)
    expect(Number((await S(a.get(`/api/compras/cuenta-corriente/${prov.id}`))).body.saldo)).toBeCloseTo(0, 2);
    const comps = (await a.get('/api/ventas/comprobantes')).body as { id: string; historico: boolean; numero: string }[];
    const fc = comps.find((c) => c.numero === '0007-00000200')!;
    expect(fc.historico).toBe(true);
    const r = await a.post(`/api/ventas/comprobantes/${fc.id}/anular`);
    expect(r.body.mensaje).toMatch(/copiado de APPLYSYS/);
    const d = (await S(a.get('/api/contabilidad/diario?desde=2026-01-01&hasta=2026-12-31'))).body as { origen: string }[];
    expect(d.every((x) => x.origen === 'applysys')).toBe(true);
  });

  it('las facturas copiadas no generan avisos en el tablero (se gestionaron en APPLYSYS)', async () => {
    const t = await a.get('/api/ventas/tablero');
    expect(t.status).toBe(200);
    expect(t.body.avisos).toEqual([]);
  });

  it('se repite desde la app solo con el diario, lo que se debe hoy y la cartera de proveedores', async () => {
    // El cliente se renombró en la app: igual se lo reconoce por su nombre de APPLYSYS
    const cli = ((await a.get('/api/ventas/clientes')).body as { id: string; nombre: string; nombreApplysys: string }[]).find((c) => c.nombre === 'EDENOR')!;
    expect(cli.nombreApplysys).toBe('EDENOR');
    expect((await a.patch(`/api/ventas/clientes/${cli.id}`, { nombre: 'Edenor' })).status).toBe(200);
    // Con el banco dado de alta, las órdenes de pago copiadas dicen de dónde salió la plata
    expect((await S(a.post('/api/caja/cuentas', { nombre: 'Banco BBVA', tipo: 'banco', moneda: 'ARS' }))).status).toBe(201);
    const r = await S(a.post('/api/contabilidad/copiar-applysys', {
      aPagarHoy: [],
      proveedoresCartera: [{ razonSocial: 'DALIA, JAVIER RICARDO', razonSocialLegal: 'Dalia Javier Ricardo', cuit: '20-25144030-2', condicionIva: 'Responsable inscripto', plazoPagoDias: 0, inscriptoGanancias: true }],
    }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ asientos: 5, clientesCreados: [], proveedoresCompletados: 1, saldoInicialClientesSinAsignar: '0.00' });
    expect(r.body.debe).toBe(r.body.haber);
    // Se reusaron el plan completo (el rubro sigue activo) y el saldo del cliente al 31/12/2025
    const plan2 = (await S(a.get('/api/contabilidad/cuentas'))).body as { codigo: string; activo: boolean }[];
    expect(plan2.find((c) => c.codigo === '1')?.activo).toBe(true);
    expect(Number((await a.get(`/api/ventas/cuenta-corriente/${cli.id}`)).body.saldo)).toBeCloseTo(0, 2);
    const prov = ((await S(a.get('/api/compras/proveedores'))).body as { nombre: string; identificacionFiscal: string; plazoPagoDias: number }[]).find((p) => p.nombre.startsWith('DALIA'))!;
    expect(prov).toMatchObject({ identificacionFiscal: '20-25144030-2', plazoPagoDias: 0 });
    expect(r.body.mediosCopiados).toBe(1);
    const op = ((await S(a.get('/api/compras/pagos'))).body as { numero: string; medios: { forma: string; importe: string; cuenta: string }[] }[]).find((p) => p.numero === 'OP-400020999')!;
    expect(op.medios).toMatchObject([{ forma: 'transferencia', importe: '421.00', cuenta: expect.stringMatching(/BBVA/) }]);
  });

  it('se puede repetir (reemplaza la copia anterior) y no se puede después de operar en la app', async () => {
    const r = await S(a.post('/api/contabilidad/copiar-applysys', { plan, saldosIniciales: { clientes: [{ razonSocial: 'EDENOR', importe: 1000 }] }, aPagarHoy: [] }));
    expect(r.status).toBe(201);
    expect((await S(a.get('/api/contabilidad/diario?desde=2026-01-01&hasta=2026-12-31'))).body).toHaveLength(5);
    const cuentas = (await S(a.get('/api/contabilidad/cuentas'))).body as { id: string; codigo: string }[];
    const id = (c: string) => cuentas.find((x) => x.codigo === c)!.id;
    expect((await S(a.post('/api/contabilidad/asientos', { fecha: '2027-01-02', descripcion: 'Primer asiento propio', lineas: [{ cuentaId: id('1120'), debe: 1 }, { cuentaId: id('1131'), haber: 1 }] }))).status).toBe(201);
    expect((await S(a.post('/api/contabilidad/copiar-applysys', { plan }))).body.mensaje).toMatch(/ya tiene asientos propios/);
  });
});
