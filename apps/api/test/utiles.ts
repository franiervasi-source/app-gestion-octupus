import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';
import { migrar } from '../src/db/migrar';
import { sembrar } from '../src/db/semilla';
import { buzonLocal } from '../src/comun/correo.service';

export const CLAVE_NUEVA = 'Una-clave-larga-2027!';

/** Borra y recrea la base de test, la migra y carga los datos iniciales con un administrador. */
export async function baseLimpia(): Promise<{ claveAdmin: string }> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await c.end();
  await migrar(process.env.DATABASE_URL);
  const { claveAdmin } = await sembrar(process.env.DATABASE_URL!, 'admin@octupus.test');
  return { claveAdmin: claveAdmin! };
}

export async function crearApp(): Promise<INestApplication> {
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication();
  configurarApp(app);
  await app.init();
  return app;
}

/** Agente con cookie de sesión que manda el encabezado X-Octupus en cada pedido. */
export function agente(app: INestApplication) {
  const a = request.agent(app.getHttpServer());
  return {
    get: (url: string) => a.get(url),
    post: (url: string, body?: object) => a.post(url).set('X-Octupus', '1').send(body ?? {}),
    patch: (url: string, body?: object) => a.patch(url).set('X-Octupus', '1').send(body ?? {}),
    delete: (url: string) => a.delete(url).set('X-Octupus', '1'),
    put: (url: string, body?: object) => a.put(url).set('X-Octupus', '1').send(body ?? {}),
  };
}
export type Agente = ReturnType<typeof agente>;

/** Primer ingreso completo: clave temporal → alta de 2FA → cambio de clave. Devuelve el secreto 2FA. */
/** Último código de ingreso mandado por email a esa dirección (en pruebas los mails quedan en el buzón local). */
export function ultimoCodigo(email: string): string {
  const m = [...buzonLocal].reverse().find((c) => c.para === email.toLowerCase());
  const codigo = m?.asunto.match(/^(\d{6}) /)?.[1];
  if (!codigo) throw new Error(`No llegó ningún código a ${email}`);
  return codigo;
}

/** Hace que un usuario use la app autenticadora en vez del código por email. */
export async function usarAppAutenticadora(email: string): Promise<void> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("update usuarios set segundo_factor = 'totp' where email = $1", [email.toLowerCase()]);
  await c.end();
}

/** Ingresa con email, clave y el segundo factor que corresponda (código por email o app autenticadora). */
export async function ingresar(a: Agente, email: string, clave: string, secreto?: string) {
  const r = await a.post('/api/auth/ingresar', { email, clave });
  if (r.status !== 200) throw new Error('ingreso: ' + JSON.stringify(r.body));
  const codigo = r.body.paso === 'codigo_email' ? ultimoCodigo(email) : authenticator.generate(secreto!);
  const v = await a.post('/api/auth/2fa/verificar', { codigo });
  if (v.status !== 200) throw new Error('verificar: ' + JSON.stringify(v.body));
}

export async function primerIngreso(a: Agente, email: string, claveTemporal: string): Promise<{ secreto: string; codigos: string[] }> {
  const r1 = await a.post('/api/auth/ingresar', { email, clave: claveTemporal });
  let secreto = '';
  let codigos: string[] = [];
  if (r1.status === 200 && r1.body.paso === 'codigo_email') {
    const v = await a.post('/api/auth/2fa/verificar', { codigo: ultimoCodigo(email) });
    if (v.status !== 200) throw new Error('codigo por email: ' + JSON.stringify(v.body));
  } else {
    if (r1.status !== 200 || r1.body.paso !== 'alta_2fa') throw new Error('ingreso: ' + JSON.stringify(r1.body));
    const r2 = await a.post('/api/auth/2fa/alta');
    const r3 = await a.post('/api/auth/2fa/confirmar', { codigo: authenticator.generate(r2.body.secreto) });
    if (r3.status !== 200) throw new Error('confirmar: ' + JSON.stringify(r3.body));
    secreto = r2.body.secreto;
    codigos = r3.body.codigosRecuperacion;
  }
  const r4 = await a.post('/api/auth/cambiar-clave', { actual: claveTemporal, nueva: CLAVE_NUEVA });
  if (r4.status !== 200) throw new Error('cambiar clave: ' + JSON.stringify(r4.body));
  return { secreto, codigos };
}
