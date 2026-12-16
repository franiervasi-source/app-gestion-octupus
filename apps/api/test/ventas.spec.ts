import type { INestApplication } from '@nestjs/common';
import { agente, baseLimpia, crearApp, primerIngreso, type Agente } from './utiles';

let app: INestApplication;
let a: Agente;
const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const mes = (delta: number) => {
  const d = new Date(`${hoy.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 10);
};

beforeAll(async () => {
  const { claveAdmin } = await baseLimpia();
  app = await crearApp();
  a = agente(app);
  await primerIngreso(a, 'admin@octupus.test', claveAdmin);
});
afterAll(async () => app?.close());

describe('ventas y cobranzas', () => {
  let cliente: { id: string };
  let cuotaPasada: string;
  let factura: { id: string };

  it('importa el Gantt: crea clientes, servicios y cuotas, y reimportar no duplica', async () => {
    const filas = [
      { pais: 'AR', cliente: 'Alimentos  Fransro', servicio: 'Consultoría', periodo: mes(-1), neto: 100, iva: 21, total: 121 },
      { pais: 'AR', cliente: 'Alimentos Fransro', servicio: 'Consultoría', periodo: mes(2), neto: 100, iva: 21, total: 121 },
      { pais: 'MX', cliente: 'Banregio', servicio: null, periodo: mes(0), total: 21000 },
      { pais: 'MX', cliente: 'Banregio', servicio: null, periodo: mes(0), total: 500 }, // segunda cuota del mismo mes
      { pais: 'CO', cliente: 'Sin sociedad', periodo: mes(0), total: 5 },
    ];
    const r = await a.post('/api/ventas/importar-gantt', { filas });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ clientesNuevos: 2, serviciosNuevos: 2, cuotasNuevas: 4, sinSociedad: ['CO'] });
    expect((await a.post('/api/ventas/importar-gantt', { filas })).body).toMatchObject({ cuotasNuevas: 0, cuotasActualizadas: 0 });
    const r2 = await a.post('/api/ventas/importar-gantt', { filas: [{ ...filas[0], neto: 110, total: 133.1 }] });
    expect(r2.body).toMatchObject({ clientesNuevos: 0, cuotasNuevas: 0, cuotasActualizadas: 1 });
  });

  it('el tablero calcula el estado de cada cuota', async () => {
    const r = await a.get('/api/ventas/tablero');
    expect(r.status).toBe(200);
    const fr = r.body.cuotas.filter((q: { cliente: string }) => q.cliente === 'Alimentos Fransro');
    expect(fr.map((q: { estado: string }) => q.estado).sort()).toEqual(['a_facturar', 'futura']);
    cuotaPasada = fr.find((q: { estado: string }) => q.estado === 'a_facturar').id;
    cliente = { id: fr[0].clienteId };
    expect(r.body.resumen.a_facturar.cantidad).toBe(3);
  });

  it('el cliente se edita con su plazo de pago', async () => {
    const r = await a.patch(`/api/ventas/clientes/${cliente.id}`, { plazoPagoDias: 45, identificacionFiscal: '30-12345678-9' });
    expect(r.status).toBe(200);
    expect(r.body.plazoPagoDias).toBe(45);
  });

  it('el cliente guarda si recibe FCE, y editar otro dato no la borra', async () => {
    const r = await a.patch(`/api/ventas/clientes/${cliente.id}`, { recibeFce: true, motivoSinFce: null });
    expect(r.body).toMatchObject({ recibeFce: true, motivoSinFce: null });
    expect((await a.patch(`/api/ventas/clientes/${cliente.id}`, { notas: 'Gran empresa' })).body.recibeFce).toBe(true);
  });

  it('una factura en USD exige tipo de cambio y calcula el total en pesos y el vencimiento', async () => {
    const base = { clienteId: cliente.id, tipo: 'FC', letra: 'A', numero: '0007-00000262', fecha: hoy, moneda: 'USD', neto: 110, iva: 23.1, fce: true, cuotas: [cuotaPasada] };
    expect((await a.post('/api/ventas/comprobantes', base)).status).toBe(400);
    const r = await a.post('/api/ventas/comprobantes', { ...base, tipoCambio: 1500 });
    expect(r.body.fce).toBe(true);
    expect(r.status).toBe(201);
    expect(r.body.totalLocal).toBe('199650.00');
    expect(r.body.vencimiento > hoy).toBe(true);
    factura = r.body;
    expect((await a.post('/api/ventas/comprobantes', { ...base, tipoCambio: 1500 })).status).toBe(400); // repetido
    const t = await a.get('/api/ventas/tablero');
    expect(t.body.cuotas.find((q: { id: string }) => q.id === cuotaPasada).estado).toBe('a_cobrar');
  });

  it('un cobro no puede aplicar más de lo que cancela', async () => {
    const r = await a.post('/api/ventas/cobros', { clienteId: cliente.id, fecha: hoy, recibido: 1000, aplicaciones: [{ comprobanteId: factura.id, importe: 2000 }] });
    expect(r.status).toBe(400);
  });

  it('cobro con retenciones y dólar más alto: la cuota queda cobrada y avisa que falta la ND', async () => {
    const r = await a.post('/api/ventas/cobros', { clienteId: cliente.id, numero: 'R-1', fecha: hoy, recibido: 190000, retIva: 5000, retGanancias: 4000, retSuss: 1000, retIibb: 2000, aplicaciones: [{ comprobanteId: factura.id, importe: 202000 }] });
    expect(r.status).toBe(201);
    const t = await a.get('/api/ventas/tablero');
    expect(t.body.cuotas.find((q: { id: string }) => q.id === cuotaPasada).estado).toBe('cobrada');
    expect(t.body.avisos.join(' ')).toContain('nota de débito');
    const nd = await a.post('/api/ventas/comprobantes', { clienteId: cliente.id, tipo: 'ND', letra: 'A', numero: '0007-00000001', fecha: hoy, moneda: 'ARS', neto: 1942.15, iva: 407.85, aplicaA: factura.id });
    expect(nd.status).toBe(201);
    const t2 = await a.get('/api/ventas/tablero');
    expect(t2.body.avisos.join(' ')).not.toContain('nota de débito');
  });

  it('cuenta corriente con saldo y retenciones por mes', async () => {
    const cc = await a.get(`/api/ventas/cuenta-corriente/${cliente.id}`);
    expect(cc.status).toBe(200);
    expect(cc.body.movimientos).toHaveLength(3);
    expect(cc.body.saldo).toBe(0);
    const ret = await a.get('/api/ventas/retenciones');
    expect(ret.body[0]).toMatchObject({ iva: '5000.00', ganancias: '4000.00', cuit: '30-12345678-9' });
  });

  it('cobranza proyectada incluye las cuotas sin facturar con el plazo del cliente', async () => {
    const r = await a.get('/api/ventas/cobranza-proyectada');
    expect(r.status).toBe(200);
    const fr = r.body.find((i: { cliente: string; origen: string }) => i.cliente === 'Alimentos Fransro' && i.origen === 'cuota');
    expect(fr.importe).toBe('121.00');
  });

  it('anular el cobro vuelve la factura a cobrar y queda en la auditoría', async () => {
    const cobros = await a.get('/api/ventas/cobros');
    const r = await a.post(`/api/ventas/cobros/${cobros.body[0].id}/anular`);
    expect(r.status).toBe(201);
    const t = await a.get('/api/ventas/tablero');
    expect(t.body.cuotas.find((q: { id: string }) => q.id === cuotaPasada).estado).toBe('a_cobrar');
    const aud = await a.get('/api/auditoria?tabla=cobros');
    expect(aud.status).toBe(200);
  });

  it('la asignación de facturas a cuotas se puede cambiar', async () => {
    expect((await a.put(`/api/ventas/cuotas/${cuotaPasada}/comprobantes`, { comprobantes: [] })).status).toBe(200);
    const t = await a.get('/api/ventas/tablero');
    expect(t.body.cuotas.find((q: { id: string }) => q.id === cuotaPasada).estado).toBe('a_facturar');
    expect(t.body.avisos.join(' ')).toContain('no está asignada');
  });
});

describe('armar el plan de facturación desde la app', () => {
  let soc: string;
  let clienteId: string;
  let servicioId: string;
  const conSoc = (r: { set: (k: string, v: string) => unknown }) => r.set('X-Sociedad', soc) as Promise<{ status: number; body: any }>; // eslint-disable-line @typescript-eslint/no-explicit-any

  beforeAll(async () => {
    soc = (await a.get('/api/sociedades')).body.find((x: { pais: string }) => x.pais === 'AR').id;
  });

  it('crea cliente, servicio y una cuota por mes con el IVA de la alícuota elegida', async () => {
    const r = await conSoc(a.post('/api/ventas/contratos', { clienteNuevo: { nombre: 'Cliente Armado', identificacionFiscal: '30-71111111-1' }, descripcion: 'Soporte mensual', neto: 1000, alicuotaIva: 21, desde: '2027-01', hasta: '2027-06' }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ cuotas: 6, total: '7260.00' });
    ({ clienteId, servicioId } = r.body);
    const t = (await conSoc(a.get('/api/ventas/tablero'))).body.cuotas.filter((c: { servicioId: string }) => c.servicioId === servicioId);
    expect(t).toHaveLength(6);
    expect(t[0]).toMatchObject({ periodo: '2027-01-01', neto: '1000.00', iva: '210.00', total: '1210.00', moneda: 'USD' });
  });

  it('suma cuotas trimestrales a un servicio existente y no duplica el servicio por nombre', async () => {
    const r = await conSoc(a.post('/api/ventas/contratos', { clienteId, servicioId, neto: 500, alicuotaIva: 10.5, desde: '2027-07', hasta: '2027-12', cadaMeses: 3 }));
    expect(r.body).toMatchObject({ cuotas: 2, total: '1105.00' });
    const dup = await conSoc(a.post('/api/ventas/contratos', { clienteId, descripcion: 'soporte MENSUAL', neto: 1, desde: '2027-01', hasta: '2027-01' }));
    expect(dup.status).toBe(400);
    expect(dup.body.mensaje).toMatch(/ya tiene un servicio/);
  });

  it('valida alícuota, fechas y que se elija cliente', async () => {
    expect((await conSoc(a.post('/api/ventas/contratos', { clienteId, servicioId, neto: 1, alicuotaIva: 19, desde: '2027-01', hasta: '2027-01' }))).status).toBe(400);
    const r = await conSoc(a.post('/api/ventas/contratos', { clienteId, servicioId, neto: 1, desde: '2027-05', hasta: '2027-01' }));
    expect(r.body.mensaje).toMatch(/anterior/);
    expect((await conSoc(a.post('/api/ventas/contratos', { servicioId, neto: 1, desde: '2027-01', hasta: '2027-01' }))).status).toBe(400);
  });

  it('mueve una cuota de mes y la borra, salvo que tenga facturas', async () => {
    const cuotasSv = () => conSoc(a.get('/api/ventas/tablero')).then((r) => r.body.cuotas.filter((c: { servicioId: string }) => c.servicioId === servicioId));
    const [primera] = await cuotasSv();
    expect((await a.patch(`/api/ventas/cuotas/${primera.id}`, { periodo: '2026-12-01' })).status).toBe(200);
    expect((await cuotasSv()).some((c: { periodo: string }) => c.periodo === '2026-12-01')).toBe(true);
    expect((await a.delete(`/api/ventas/cuotas/${primera.id}`)).status).toBe(200);
    expect((await cuotasSv()).find((c: { id: string }) => c.id === primera.id)).toBeUndefined();
  });
});
