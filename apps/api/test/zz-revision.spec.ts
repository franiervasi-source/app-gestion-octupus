// Servidor local para revisar pantallas con datos reales (no se sube al repo)
import { readFileSync, writeFileSync } from 'node:fs';
import request from 'supertest';
import { baseLimpia, crearApp, CLAVE_NUEVA, ultimoCodigo } from './utiles';

const J = (f: string) => JSON.parse(readFileSync('/home/claude/analisis/' + f, 'utf8'));

it('revision', async () => {
  const { claveAdmin } = await baseLimpia();
  const app = await crearApp();
  await app.listen(3000);
  const a = request.agent(app.getHttpServer());
  const P = (u: string, b: object, s?: string) => { const r = a.post(u).set('X-Octupus', '1'); if (s) r.set('X-Sociedad', s); return r.send(b); };
  let cookies: string[] = [];
  for (const r of [await P('/api/auth/ingresar', { email: 'admin@octupus.test', clave: claveAdmin }), await P('/api/auth/2fa/verificar', { codigo: ultimoCodigo('admin@octupus.test') }), await P('/api/auth/cambiar-clave', { actual: claveAdmin, nueva: CLAVE_NUEVA })]) {
    const sc = r.headers['set-cookie'] as unknown as string[] | undefined;
    if (sc?.length) cookies = sc;
  }
  const soc = (await a.get('/api/sociedades')).body.find((s: { pais: string }) => s.pais === 'AR').id;
  for (const [nombre, tipo] of [['Banco BBVA', 'banco'], ['Banco Galicia', 'banco'], ['Caja chica', 'caja']]) await P('/api/caja/cuentas', { nombre, tipo, moneda: 'ARS' }, soc);
  const plan = J('plan.json') as { codigo: string; nombre: string; imputable: boolean }[];
  const nom = new Map(plan.map((c) => [c.codigo, c.nombre]));
  const diario = (J('diario_al_16_tarde.json') as Record<string, unknown>[]).map((x) => ({ fecha: x.fecha, asiento: x.asiento, cuenta: x.cuentaCodigo, descripcion: nom.get(String(x.cuentaCodigo)) ?? String(x.cuentaCodigo), debe: x.debe, haber: x.haber, tipo: x.tipo, concepto: x.concepto, comprobante: x.comprobante, numero: x.numero, departamento: null, razonSocial: x.razonSocial }));
  const r1 = await P('/api/erp/diario', { archivo: 'Libro_Diario.xlsx', lineas: diario }, soc);
  const clientes = [['AMX (CLARO)PQ', 'Claro'], ['EDENOR', 'Edenor'], ['REDOO SRL', 'Redoo'], ['URBANO EXPRESS ARGENTINA', 'Urbano'], ['LIFE SEGUROS DE PERSONAS', 'Life Seguros']].map(([razonSocial, nombre]) => ({ razonSocial, nombre }));
  const aPagarHoy = Object.entries(J('ap_completo.json') as Record<string, number>).map(([razonSocial, importe]) => ({ razonSocial, importe }));
  const r2 = await P('/api/contabilidad/copiar-applysys', { plan: plan.map(({ codigo, nombre, imputable }) => ({ codigo, nombre, imputable })), clientes, saldosIniciales: { clientes: [{ razonSocial: 'AMX (CLARO)PQ', importe: 14672871.4 }, { razonSocial: 'REDOO SRL', importe: 13352740.21 }, { razonSocial: 'URBANO EXPRESS ARGENTINA', importe: 18216694.6 }] }, aPagarHoy }, soc);
  const cookie = cookies.map((c) => c.split(';')[0]);
  writeFileSync('/tmp/revision.json', JSON.stringify({ r1: r1.body, r2: { status: r2.status, ...r2.body }, cookie }));
  await new Promise((r) => setTimeout(r, 50 * 60 * 1000));
}, 60 * 60 * 1000);
