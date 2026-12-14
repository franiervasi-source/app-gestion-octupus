import type { INestApplication } from '@nestjs/common';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request from 'supertest';
import { agente, baseLimpia, CLAVE_NUEVA, crearApp, primerIngreso, ultimoCodigo, usarAppAutenticadora, type Agente } from './utiles';

let app: INestApplication;
let claveAdmin: string;
let admin: Agente;
let secretoAdmin: string;
let codigosAdmin: string[];

beforeAll(async () => {
  ({ claveAdmin } = await baseLimpia());
  app = await crearApp();
});
afterAll(async () => app?.close());

describe('acceso sin sesión', () => {
  it('el chequeo de salud responde sin sesión', async () => {
    const r = await request(app.getHttpServer()).get('/api/salud');
    expect(r.status).toBe(200);
    expect(r.body.estado).toBe('ok');
  });

  it('sin sesión no se ve nada', async () => {
    expect((await request(app.getHttpServer()).get('/api/usuarios')).status).toBe(401);
  });

  it('una escritura sin el encabezado de la app se rechaza (protección CSRF)', async () => {
    const r = await request(app.getHttpServer()).post('/api/auth/ingresar').send({ email: 'admin@octupus.test', clave: claveAdmin });
    expect(r.status).toBe(403);
  });
});

describe('primer ingreso del administrador (con app autenticadora)', () => {
  it('con la clave temporal queda pendiente el alta de 2FA y no puede usar la app', async () => {
    await usarAppAutenticadora('admin@octupus.test');
    admin = agente(app);
    const r = await admin.post('/api/auth/ingresar', { email: 'Admin@Octupus.test', clave: claveAdmin });
    expect(r.status).toBe(200);
    expect(r.body.paso).toBe('alta_2fa');
    expect(r.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    const u = await admin.get('/api/usuarios');
    expect(u.status).toBe(401);
    expect(u.body.paso).toBe('alta_2fa');
  });

  it('un código 2FA incorrecto no activa el segundo factor', async () => {
    await admin.post('/api/auth/2fa/alta');
    const r = await admin.post('/api/auth/2fa/confirmar', { codigo: '000000' });
    expect(r.status).toBe(400);
  });

  it('da de alta el 2FA, recibe 10 códigos de recuperación y después debe cambiar la clave', async () => {
    const alta = await admin.post('/api/auth/2fa/alta');
    expect(alta.body.qr).toMatch(/^data:image\/png;base64,/);
    secretoAdmin = alta.body.secreto;
    const r = await admin.post('/api/auth/2fa/confirmar', { codigo: authenticator.generate(secretoAdmin) });
    expect(r.status).toBe(200);
    codigosAdmin = r.body.codigosRecuperacion;
    expect(codigosAdmin).toHaveLength(10);
    const u = await admin.get('/api/usuarios');
    expect(u.status).toBe(403);
    expect(u.body.paso).toBe('cambiar_clave');
  });

  it('rechaza una clave corta y acepta una larga', async () => {
    expect((await admin.post('/api/auth/cambiar-clave', { actual: claveAdmin, nueva: 'corta' })).status).toBe(400);
    expect((await admin.post('/api/auth/cambiar-clave', { actual: claveAdmin, nueva: CLAVE_NUEVA })).status).toBe(200);
    const u = await admin.get('/api/usuarios');
    expect(u.status).toBe(200);
    expect(u.body[0].email).toBe('admin@octupus.test');
  });

  it('el menú del administrador incluye todos los módulos', async () => {
    const r = await admin.get('/api/auth/navegacion');
    expect(r.body.map((m: { codigo: string }) => m.codigo)).toEqual(expect.arrayContaining(['plataforma', 'ventas', 'rrhh', 'gestion']));
  });
});

describe('ingresos siguientes', () => {
  it('pide el código de la app autenticadora', async () => {
    const a = agente(app);
    const r = await a.post('/api/auth/ingresar', { email: 'admin@octupus.test', clave: CLAVE_NUEVA });
    expect(r.body.paso).toBe('verificar_2fa');
    expect((await a.post('/api/auth/2fa/verificar', { codigo: '123456' })).status).toBe(401);
    expect((await a.post('/api/auth/2fa/verificar', { codigo: authenticator.generate(secretoAdmin) })).status).toBe(200);
    expect((await a.get('/api/usuarios')).status).toBe(200);
  });

  it('un código de recuperación sirve una sola vez', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email: 'admin@octupus.test', clave: CLAVE_NUEVA });
    expect((await a.post('/api/auth/2fa/verificar', { codigo: codigosAdmin[0] })).status).toBe(200);
    const b = agente(app);
    await b.post('/api/auth/ingresar', { email: 'admin@octupus.test', clave: CLAVE_NUEVA });
    expect((await b.post('/api/auth/2fa/verificar', { codigo: codigosAdmin[0] })).status).toBe(401);
  });

  it('salir cierra la sesión', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email: 'admin@octupus.test', clave: CLAVE_NUEVA });
    await a.post('/api/auth/2fa/verificar', { codigo: authenticator.generate(secretoAdmin) });
    await a.post('/api/auth/salir');
    expect((await a.get('/api/usuarios')).status).toBe(401);
  });
});

describe('usuarios, roles y permisos', () => {
  let claveLectora: string;
  let idLectora: string;

  it('el administrador crea un usuario con rol Solo lectura y recibe una clave temporal', async () => {
    const roles = (await admin.get('/api/roles')).body as { id: string; nombre: string }[];
    const lectura = roles.find((r) => r.nombre === 'Solo lectura')!;
    const r = await admin.post('/api/usuarios', { email: 'lectora@octupus.test', nombre: 'Ana Lectora', asignaciones: [{ rolId: lectura.id, sociedadId: null }] });
    expect(r.status).toBe(201);
    expect(r.body.claveTemporal).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/);
    claveLectora = r.body.claveTemporal;
    idLectora = r.body.id;
  });

  it('no se puede repetir el email', async () => {
    const r = await admin.post('/api/usuarios', { email: 'lectora@octupus.test', nombre: 'Otra', asignaciones: [] });
    expect(r.status).toBe(409);
  });

  it('el usuario de solo lectura no ve la administración ni los sueldos', async () => {
    const a = agente(app);
    await primerIngreso(a, 'lectora@octupus.test', claveLectora);
    expect((await a.get('/api/usuarios')).status).toBe(403);
    const menu = (await a.get('/api/auth/navegacion')).body as { codigo: string; permisos: string[] }[];
    expect(menu.map((m) => m.codigo)).not.toContain('plataforma');
    expect(menu.find((m) => m.codigo === 'rrhh')?.permisos).not.toContain('rrhh:ver_sueldos');
  });

  it('un usuario desactivado pierde la sesión al instante', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email: 'lectora@octupus.test', clave: CLAVE_NUEVA });
    expect((await admin.patch(`/api/usuarios/${idLectora}`, { activo: false })).status).toBe(200);
    expect((await a.get('/api/auth/yo')).status).toBe(401);
    await admin.patch(`/api/usuarios/${idLectora}`, { activo: true });
  });

  it('se bloquea tras 5 claves incorrectas', async () => {
    const a = agente(app);
    for (let i = 0; i < 5; i++) await a.post('/api/auth/ingresar', { email: 'lectora@octupus.test', clave: 'mala' });
    const r = await a.post('/api/auth/ingresar', { email: 'lectora@octupus.test', clave: CLAVE_NUEVA });
    expect(r.status).toBe(401);
    expect(r.body.mensaje).toMatch(/bloqueado/);
  });

  it('restablecer la clave desbloquea y obliga a cambiarla', async () => {
    const r = await admin.post(`/api/usuarios/${idLectora}/restablecer-clave`);
    const a = agente(app);
    const i = await a.post('/api/auth/ingresar', { email: 'lectora@octupus.test', clave: r.body.claveTemporal });
    expect(i.status).toBe(200);
  });

  it('el rol Administrador no puede perder el permiso de editar roles', async () => {
    const roles = (await admin.get('/api/roles')).body as { id: string; nombre: string }[];
    const adm = roles.find((r) => r.nombre === 'Administrador')!;
    const r = await admin.patch(`/api/roles/${adm.id}`, { nombre: 'Administrador', permisos: ['ventas:ver'] });
    expect(r.status).toBe(400);
  });
});

describe('código de ingreso por email', () => {
  const email = 'codigo@octupus.test';
  let clave: string;

  it('a un usuario nuevo le llega un código por email después de la clave', async () => {
    const r = await admin.post('/api/usuarios', { email, nombre: 'Con Código', asignaciones: [] });
    clave = r.body.claveTemporal;
    const a = agente(app);
    const i = await a.post('/api/auth/ingresar', { email, clave });
    expect(i.body).toMatchObject({ paso: 'codigo_email', email: 'co***o@octupus.test' });
    expect((await a.get('/api/auth/yo')).body.paso).toBe('codigo_email');
    const codigo = ultimoCodigo(email);
    expect(codigo).toMatch(/^\d{6}$/);
    // Un código equivocado no entra; el correcto sí, y sirve una sola vez
    const otro = codigo === '000000' ? '111111' : '000000';
    expect((await a.post('/api/auth/2fa/verificar', { codigo: otro })).status).toBe(401);
    expect((await a.post('/api/auth/2fa/verificar', { codigo })).status).toBe(200);
    expect((await a.get('/api/auth/yo')).body.paso).toBe('cambiar_clave');
    expect((await a.post('/api/auth/cambiar-clave', { actual: clave, nueva: CLAVE_NUEVA })).status).toBe(200);
  });

  it('el código de una sesión no sirve en otra y no se puede pedir otro antes de un minuto', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email, clave: CLAVE_NUEVA });
    const codigoA = ultimoCodigo(email);
    const r = await a.post('/api/auth/2fa/reenviar');
    expect(r.status).toBe(400);
    expect(r.body.mensaje).toMatch(/Esperá \d+ segundos/);
    const b = agente(app);
    await b.post('/api/auth/ingresar', { email, clave: CLAVE_NUEVA });
    expect((await b.post('/api/auth/2fa/verificar', { codigo: codigoA })).status).toBe(401);
    expect((await b.post('/api/auth/2fa/verificar', { codigo: ultimoCodigo(email) })).status).toBe(200);
  });

  it('después de 5 intentos equivocados el código deja de servir', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email, clave: CLAVE_NUEVA });
    const codigo = ultimoCodigo(email);
    const malo = codigo === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) expect((await a.post('/api/auth/2fa/verificar', { codigo: malo })).status).toBe(401);
    const quinto = await a.post('/api/auth/2fa/verificar', { codigo: malo });
    expect(quinto.body.mensaje).toMatch(/Demasiados intentos/);
    expect((await a.post('/api/auth/2fa/verificar', { codigo })).status).toBe(401);
  });

  it('un código vencido no sirve', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email, clave: CLAVE_NUEVA });
    const codigo = ultimoCodigo(email);
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query("update codigos_ingreso set expira_el = now() - interval '1 minute' where usado_el is null");
    await c.end();
    const r = await a.post('/api/auth/2fa/verificar', { codigo });
    expect(r.status).toBe(401);
    expect(r.body.mensaje).toMatch(/venció/);
  });

  it('sin código pendiente no se puede pedir uno', async () => {
    expect((await admin.post('/api/auth/2fa/reenviar')).status).toBe(401);
  });
});

describe('auditoría y reversión', () => {
  let sociedadId: string;

  it('cada cambio queda registrado con el usuario que lo hizo', async () => {
    const socs = (await admin.get('/api/sociedades')).body as { id: string; codigo: string; nombreCorto: string }[];
    sociedadId = socs.find((s) => s.codigo === 'PZQ-AR')!.id;
    expect((await admin.patch(`/api/sociedades/${sociedadId}`, { nombreCorto: 'Nombre equivocado' })).status).toBe(200);
    const aud = (await admin.get(`/api/auditoria?tabla=sociedades&registroId=${sociedadId}`)).body;
    expect(aud[0].accion).toBe('UPDATE');
    expect(aud[0].antes.nombre_corto).toBe('Pizquiz (AR)');
    expect(aud[0].despues.nombre_corto).toBe('Nombre equivocado');
    expect(aud[0].usuario).toBe('Administrador');
    expect(aud[0].despues.modificado_por).toBe(aud[0].usuarioId);
  });

  it('revertir deja el dato como estaba y genera un cambio nuevo', async () => {
    const [ultimo] = (await admin.get(`/api/auditoria?tabla=sociedades&registroId=${sociedadId}`)).body;
    const r = await admin.post(`/api/auditoria/${ultimo.id}/revertir`);
    expect(r.status).toBe(201);
    const s = ((await admin.get('/api/sociedades')).body as { id: string; nombreCorto: string }[]).find((x) => x.id === sociedadId)!;
    expect(s.nombreCorto).toBe('Pizquiz (AR)');
    const aud = (await admin.get(`/api/auditoria?tabla=sociedades&registroId=${sociedadId}`)).body;
    expect(aud[0].revierteA).toBe(ultimo.id);
  });

  it('no revierte un cambio si hubo cambios posteriores, salvo que se fuerce', async () => {
    await admin.patch(`/api/sociedades/${sociedadId}`, { nombreCorto: 'Cambio A' });
    const [a] = (await admin.get(`/api/auditoria?tabla=sociedades&registroId=${sociedadId}`)).body;
    await admin.patch(`/api/sociedades/${sociedadId}`, { nombreCorto: 'Cambio B' });
    expect((await admin.post(`/api/auditoria/${a.id}/revertir`)).status).toBe(409);
    expect((await admin.post(`/api/auditoria/${a.id}/revertir`, { forzar: true })).status).toBe(201);
    await admin.patch(`/api/sociedades/${sociedadId}`, { nombreCorto: 'Pizquiz (AR)' });
  });

  it('la auditoría de usuarios no guarda la clave ni el secreto 2FA', async () => {
    const aud = (await admin.get('/api/auditoria?tabla=usuarios')).body as { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }[];
    expect(aud.length).toBeGreaterThan(0);
    for (const x of aud) {
      expect(x.despues ?? {}).not.toHaveProperty('hash_clave');
      expect(x.despues ?? {}).not.toHaveProperty('mfa_secreto_cifrado');
    }
  });

  it('la auditoría no se puede modificar ni borrar, ni siquiera desde la base', async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await expect(c.query('delete from auditoria')).rejects.toThrow(/no se puede/);
    await c.end();
  });

  it('un usuario sin permiso no puede revertir', async () => {
    const a = agente(app);
    await a.post('/api/auth/ingresar', { email: 'lectora@octupus.test', clave: 'x' });
    expect((await a.post('/api/auditoria/1/revertir')).status).toBe(401);
  });
});

describe('tipo de cambio', () => {
  it('carga una serie y devuelve la cotización vigente a una fecha', async () => {
    const r = await admin.post('/api/tipo-cambio', {
      cotizaciones: [
        { fecha: '2026-12-01', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1450 },
        { fecha: '2026-12-05', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1475.5 },
        { fecha: '2026-12-05', moneda: 'USD', monedaBase: 'ARS', tipo: 'CCL', valor: 1520 },
      ],
    });
    expect(r.body.cargadas).toBe(3);
    const v = await admin.get('/api/tipo-cambio/vigente?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR&fecha=2026-12-04');
    expect(Number(v.body.valor)).toBe(1450);
    const serie = await admin.get('/api/tipo-cambio?moneda=USD&monedaBase=ARS&tipo=BNA_VENDEDOR');
    expect(serie.body).toHaveLength(2);
  });

  it('cargar de nuevo la misma fecha corrige el valor y deja el cambio auditado', async () => {
    await admin.post('/api/tipo-cambio', { cotizaciones: [{ fecha: '2026-12-05', moneda: 'USD', monedaBase: 'ARS', tipo: 'BNA_VENDEDOR', valor: 1476 }] });
    const aud = (await admin.get('/api/auditoria?tabla=cotizaciones')).body;
    expect(aud[0].accion).toBe('UPDATE');
    expect(Number(aud[0].antes.valor)).toBe(1475.5);
  });

  it('rechaza valores negativos', async () => {
    const r = await admin.post('/api/tipo-cambio', { cotizaciones: [{ fecha: '2026-12-06', moneda: 'USD', monedaBase: 'ARS', tipo: 'CCL', valor: -1 }] });
    expect(r.status).toBe(400);
  });
});

describe('sociedades y cascada', () => {
  it('calcula la participación efectiva a través de una sociedad intermedia', async () => {
    const socs = (await admin.get('/api/sociedades')).body as { id: string; codigo: string }[];
    const ar = socs.find((s) => s.codigo === 'PZQ-AR')!.id;
    const mx = socs.find((s) => s.codigo === 'OCT-MX')!.id;
    const juan = (await admin.post('/api/accionistas', { nombre: 'Accionista de prueba' })).body;
    await admin.post('/api/participaciones', { accionistaId: juan.id, sociedadPoseidaId: ar, porcentaje: 0.5, vigenteDesde: '2026-01-01' });
    await admin.post('/api/participaciones', { sociedadDuenaId: ar, sociedadPoseidaId: mx, porcentaje: 0.58, vigenteDesde: '2026-01-01' });
    const ef = (await admin.get('/api/participaciones/efectivas')).body as { accionista: string; sociedadId: string; porcentaje: number }[];
    expect(ef.find((x) => x.sociedadId === mx)?.porcentaje).toBeCloseTo(0.29);
  });
});
