import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
let soc: string;
type R = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const S = async (r: { set: (k: string, v: string) => unknown }) => (await (r.set('X-Sociedad', soc) as Promise<R>)) as R;
const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
  soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
});
afterAll(async () => app?.close());

describe('compras y pagos', () => {
  let prov: string;
  let factura: string;
  let cuentas: { id: string; codigo: string }[];

  it('alta de proveedor con su cuenta de gasto', async () => {
    cuentas = (await S(a.get('/api/contabilidad/cuentas'))).body;
    const r = await S(a.post('/api/compras/proveedores', { nombre: 'Microsoft', identificacionFiscal: '30-70749823-1', cuentaGastoId: cuentas.find((c) => c.codigo === '5.2.06')!.id, plazoPagoDias: 15 }));
    expect(r.status).toBe(201);
    prov = r.body.id;
  });

  it('factura recibida: calcula total y vencimiento, no admite repetidas y se contabiliza', async () => {
    const b = { proveedorId: prov, tipo: 'FC', letra: 'A', numero: '0003-00001234', fecha: hoy, neto: 10000, iva: 2100, percepcionIva: 300, percepcionIibb: 150 };
    const r = await S(a.post('/api/compras/facturas', b));
    expect(r.status).toBe(201);
    expect(r.body.total).toBe('12550.00');
    expect(r.body.vencimiento > hoy).toBe(true);
    factura = r.body.id;
    expect((await S(a.post('/api/compras/facturas', b))).status).toBe(400);
    const d = await S(a.get('/api/contabilidad/diario'));
    expect(d.body.at(-1).origen).toBe('factura_compra');
    expect(d.body.at(-1).lineas.map((l: { codigo: string }) => l.codigo)).toEqual(['5.2.06', '1.1.03.01', '1.1.03.06', '1.1.03.09', '2.1.01.01']);
  });

  it('pago con retención de Ganancias practicada: cancela la factura y va a SICORE', async () => {
    const cajas = (await S(a.get('/api/caja/cuentas'))).body as { id: string; nombre: string }[];
    expect((await S(a.post('/api/compras/pagos', { proveedorId: prov, fecha: hoy, pagado: 100, aplicaciones: [{ facturaCompraId: factura, importe: 12550 }] }))).status).toBe(400);
    const r = await S(a.post('/api/compras/pagos', { proveedorId: prov, numero: 'OP-1', fecha: hoy, cuentaTesoreriaId: cajas.find((c) => c.nombre === 'Galicia')!.id, pagado: 11800, retGanancias: 750, aplicaciones: [{ facturaCompraId: factura, importe: 12550 }] }));
    expect(r.status).toBe(201);
    const fs = await S(a.get('/api/compras/facturas'));
    expect(fs.body[0].estado).toBe('saldada');
    const d = await S(a.get('/api/contabilidad/diario'));
    expect(d.body.at(-1).lineas.map((l: { codigo: string }) => l.codigo)).toEqual(['2.1.01.01', '1.1.01.11', '2.1.03.04']);
    const ret = await S(a.get('/api/compras/retenciones-practicadas'));
    expect(ret.body[0]).toMatchObject({ ganancias: '750.00', cuit: '30-70749823-1' });
    const cc = await a.get(`/api/compras/cuenta-corriente/${prov}`);
    expect(cc.body.saldo).toBe(0);
  });

  it('IVA compras del período y anulación con contraasiento', async () => {
    const iva = await S(a.get('/api/compras/iva-compras'));
    expect(iva.body[0]).toMatchObject({ neto: '10000.00', iva: '2100.00', percepcionIva: '300.00' });
    const pg = (await S(a.get('/api/compras/pagos'))).body[0];
    expect((await a.post(`/api/compras/pagos/${pg.id}/anular`)).status).toBe(201);
    const d = await S(a.get('/api/contabilidad/diario'));
    expect(d.body.at(-1).origen).toBe('anulacion');
    expect((await S(a.get('/api/compras/facturas'))).body[0].estado).not.toBe('saldada');
  });
});
