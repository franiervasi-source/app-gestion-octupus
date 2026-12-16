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

describe('retención de Ganancias automática (RG 830)', () => {
  let prov: string;
  const facturar = async (numero: string, neto: number) => (await S(a.post('/api/compras/facturas', { proveedorId: prov, tipo: 'FC', letra: 'A', numero, fecha: hoy, neto, iva: neto * 0.21 }))).body;
  it('sin concepto cargado avisa que falta', async () => {
    prov = (await S(a.post('/api/compras/proveedores', { nombre: 'Consultora X', sujetoRetencion: true }))).body.id;
    const f = await facturar('0001-00000001', 100000);
    const r = await S(a.post('/api/compras/pagos/calcular-retencion', { proveedorId: prov, fecha: hoy, aplicaciones: [{ facturaCompraId: f.id, importe: 121000 }] }));
    expect(r.body).toMatchObject({ aplica: false });
    expect(r.body.motivo).toContain('concepto');
  });
  it('servicios: base sin IVA, acumula en el mes y guarda el cálculo en el pago', async () => {
    await a.patch(`/api/compras/proveedores/${prov}`, { regimenGanancias: 94 });
    const f = await facturar('0001-00000002', 1000000);
    const r = await S(a.post('/api/compras/pagos/calcular-retencion', { proveedorId: prov, fecha: hoy, aplicaciones: [{ facturaCompraId: f.id, importe: 1210000 }] }));
    expect(r.body).toMatchObject({ aplica: true, base: '1000000.00', minimoNoSujeto: '67170.00', retencion: '18656.60' });
    const pg = await S(a.post('/api/compras/pagos', { proveedorId: prov, fecha: hoy, pagado: 1210000 - 18656.6, retGanancias: 18656.6, aplicaciones: [{ facturaCompraId: f.id, importe: 1210000 }] }));
    expect(pg.status).toBe(201);
    expect(pg.body).toMatchObject({ regimenGanancias: 94, baseGanancias: '1000000.00', numero: 'OP-00000002' }); // sigue a la OP-1 cargada antes
    const f2 = await facturar('0001-00000003', 500000);
    const r2 = await S(a.post('/api/compras/pagos/calcular-retencion', { proveedorId: prov, fecha: hoy, aplicaciones: [{ facturaCompraId: f2.id, importe: 605000 }] }));
    expect(r2.body).toMatchObject({ pagosAnteriores: 1, acumulado: '1500000.00', retencion: '10000.00' });
  });
  it('con certificado de exclusión vigente no retiene', async () => {
    await a.patch(`/api/compras/proveedores/${prov}`, { exclusionGananciasHasta: '2099-12-31' });
    const f = await facturar('0001-00000004', 500000);
    const r = await S(a.post('/api/compras/pagos/calcular-retencion', { proveedorId: prov, fecha: hoy, aplicaciones: [{ facturaCompraId: f.id, importe: 605000 }] }));
    expect(r.body.retencion).toBe('0.00');
  });
});

describe('pasaje de proveedores desde APPLYSYS', () => {
  it('crea, actualiza por CUIT, descarta lo que no es proveedor y devuelve qué revisar', async () => {
    const filas = [
      { ProveedorCodigo: 'PROV0001', ProveedorRazonSocial: 'By Hard', RazonSocial1: 'Chiogna, Horacio s.', Cuit: '20-04025674-2', IvaCondicion: 'IVA RESPONSABLE INSCRIPTO', Ganancias: 'Si', Liberacion: 100, GananciaRetencionConcepto: 'Servicios', CUentaContable: 'Proveedores ', CondicionPago: 'CONTADO' },
      { ProveedorCodigo: 'PROV0200', ProveedorRazonSocial: 'METRO GAS S.A.', Cuit: '30-65786367-6', IvaCondicion: 'IVA RESPONSABLE INSCRIPTO', Ganancias: 'Si', Liberacion: 100, GananciaRetencionConcepto: 'Honorarios', CUentaContable: 'Proveedores ' },
      { ProveedorCodigo: 'IMP0001', ProveedorRazonSocial: 'AFIP SALDO DDJJ IVA', CUentaContable: 'Iva Saldo DDJJ a Pagar' },
    ];
    const r = await S(a.post('/api/compras/proveedores/importar-applysys', { filas }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ nuevos: 2, actualizados: 0, descartados: 1 });
    expect(r.body.revisar[0].motivos[0]).toContain('Honorarios');
    const r2 = await S(a.post('/api/compras/proveedores/importar-applysys', { filas }));
    expect(r2.body).toMatchObject({ nuevos: 0, actualizados: 2 });
    const ps = (await S(a.get('/api/compras/proveedores'))).body as { nombre: string; regimenGanancias: number; notas: string }[];
    expect(ps.find((p) => p.nombre === 'By Hard')).toMatchObject({ regimenGanancias: 94 });
  });
});

describe('factura de compra con varias líneas, como en APPLYSYS', () => {
  let prov: string;
  let gastos: { id: string; codigo: string }[];

  beforeAll(async () => {
    const cuentas = (await S(a.get('/api/contabilidad/cuentas'))).body as { id: string; codigo: string; imputable: boolean }[];
    gastos = cuentas.filter((c) => c.imputable && c.codigo.startsWith('5.2')).slice(0, 2);
    prov = (await S(a.post('/api/compras/proveedores', { nombre: 'Dalia Javier Ricardo', identificacionFiscal: '20-17254663-4', cuentaGastoId: gastos[0].id }))).body.id;
  });

  const dalia = () => ({
    proveedorId: prov,
    tipo: 'FC',
    letra: 'A',
    numero: '0002-00004152',
    fecha: hoy,
    fechaDdjj: hoy,
    lineas: [
      { cuentaId: gastos[0].id, tipoIva: 'gravado', alicuota: 21, importe: 46942.15, iva: 9857.85, comentario: 'Librería' },
      { cuentaId: gastos[1].id, tipoIva: 'gravado', alicuota: 10.5, importe: 33726.19, iva: 3541.25, departamento: 'Único' },
    ],
    percepciones: [{ tipo: 'iibb', jurisdiccion: '902', importe: 1200 }],
  });

  it('rechaza IVA que no corresponde a la alícuota y percepciones de IIBB sin provincia', async () => {
    const mal = dalia();
    mal.lineas[1].iva = 7000;
    const r = await S(a.post('/api/compras/facturas', mal));
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toMatch(/Línea 2: El IVA/);
    expect((await S(a.post('/api/compras/facturas', { ...dalia(), percepciones: [{ tipo: 'iibb', importe: 10 }] }))).status).toBe(400);
  });

  it('suma las líneas, guarda el detalle y contabiliza cada cuenta por separado', async () => {
    const r = await S(a.post('/api/compras/facturas', dalia()));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ neto: '80668.34', iva: '13399.10', percepcionIibb: '1200.00', total: '95267.44' });
    const det = await S(a.get(`/api/compras/facturas/${r.body.id}`));
    expect(det.body.lineas.map((l: { importe: string; alicuota: string }) => [l.importe, Number(l.alicuota)])).toEqual([['46942.15', 21], ['33726.19', 10.5]]);
    expect(det.body.percepciones[0]).toMatchObject({ tipo: 'iibb', jurisdiccion: '902', importe: '1200.00' });
    const d = await S(a.get('/api/contabilidad/diario'));
    const asiento = d.body.at(-1);
    expect(asiento.origen).toBe('factura_compra');
    expect(asiento.lineas.map((l: { codigo: string; debe: string }) => [l.codigo, Number(l.debe)])).toEqual([
      [gastos[0].codigo, 46942.15],
      [gastos[1].codigo, 33726.19],
      ['1.1.03.01', 13399.1],
      ['1.1.03.09', 1200],
      ['2.1.01.01', 0],
    ]);
  });
});


describe('proveedores de sueldos', () => {
  it('se marcan como de sueldos y siguen siendo proveedores comunes', async () => {
    const r = await S(a.post('/api/compras/proveedores', { nombre: 'SUELDOSPQ', sueldos: true }));
    expect(r.status).toBe(201);
    expect(r.body.sueldos).toBe(true);
    const otro = await S(a.post('/api/compras/proveedores', { nombre: 'CARGAS SOCIALES PQ' }));
    expect(otro.body.sueldos).toBe(false);
    const e = await S(a.patch(`/api/compras/proveedores/${otro.body.id}`, { sueldos: true }));
    expect(e.body.sueldos).toBe(true);
    const l = (await S(a.get('/api/compras/proveedores'))).body.filter((p: { sueldos: boolean }) => p.sueldos).map((p: { nombre: string }) => p.nombre).sort();
    expect(l).toEqual(['CARGAS SOCIALES PQ', 'SUELDOSPQ']);
  });
});

describe('orden de pago como en APPLYSYS', () => {
  it('marca si al proveedor se le retiene, con motivo, quién y cuándo', async () => {
    const p = await S(a.post('/api/compras/proveedores', { nombre: 'APPLYSYS PQ', identificacionFiscal: '30-71111111-5' }));
    expect((await S(a.post(`/api/compras/proveedores/${p.body.id}/retencion`, { sujetoRetencion: false, motivo: '' }))).status).toBe(400);
    const r = await S(a.post(`/api/compras/proveedores/${p.body.id}/retencion`, { sujetoRetencion: false, motivo: 'Monotributista, no corresponde retener' }));
    expect(r.status).toBe(201);
    const l = (await S(a.get('/api/compras/proveedores'))).body.find((x: { id: string }) => x.id === p.body.id);
    expect(l).toMatchObject({ sujetoRetencion: false, retencionMotivo: 'Monotributista, no corresponde retener', retencionDefinidaPorNombre: expect.any(String) });
    expect(l.retencionDefinidaEl).toBeTruthy();
    const calc = await S(a.post('/api/compras/pagos/calcular-retencion', { proveedorId: p.body.id, fecha: hoy, aplicaciones: [] }));
    expect(calc.body.aplica).toBe(false);
  });

  it('varias formas de pago: lo pagado es la suma y cada cuenta se acredita por lo suyo', async () => {
    const cajas = ((await S(a.get('/api/caja/cuentas'))).body as { id: string; nombre: string; tipo: string; moneda: string }[]).filter((c) => c.tipo !== 'inversion' && c.moneda === 'ARS');
    const prov = (await S(a.post('/api/compras/proveedores', { nombre: 'Proveedor OP mixta' }))).body.id;
    const f = (await S(a.post('/api/compras/facturas', { proveedorId: prov, tipo: 'FC', letra: 'A', numero: '0001-00000077', fecha: hoy, neto: 1000, iva: 210 }))).body;
    const r = await S(a.post('/api/compras/pagos', {
      proveedorId: prov,
      fecha: hoy,
      pagado: 0,
      aplicaciones: [{ facturaCompraId: f.id, importe: 1210 }],
      medios: [
        { forma: 'transferencia', cuentaTesoreriaId: cajas[0].id, importe: 1000, comentario: 'Orden de pago a proveedor' },
        { forma: 'efectivo', cuentaTesoreriaId: cajas[1].id, importe: 210 },
      ],
    }));
    expect(r.status).toBe(201);
    expect(r.body.pagado).toBe('1210.00');
    const pg = (await S(a.get('/api/compras/pagos'))).body.find((x: { id: string }) => x.id === r.body.id);
    expect(pg.medios.map((m: { forma: string; importe: string; cuenta: string }) => [m.forma, m.importe, m.cuenta])).toEqual([['transferencia', '1000.00', cajas[0].nombre], ['efectivo', '210.00', cajas[1].nombre]]);
    const d = await S(a.get('/api/contabilidad/diario'));
    const ult = d.body.at(-1);
    expect(ult.origen).toBe('pago');
    expect(ult.lineas.length).toBe(3);
    expect(ult.lineas.slice(1).map((l: { haber: string }) => l.haber)).toEqual(['1000.00', '210.00']);
  });
});
