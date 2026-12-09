import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { authenticator } from 'otplib';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';
import { migrar } from '../src/db/migrar';
import { sembrar } from '../src/db/semilla';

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
    put: (url: string, body?: object) => a.put(url).set('X-Octupus', '1').send(body ?? {}),
  };
}
export type Agente = ReturnType<typeof agente>;

/** Primer ingreso completo: clave temporal → alta de 2FA → cambio de clave. Devuelve el secreto 2FA. */
export async function primerIngreso(a: Agente, email: string, claveTemporal: string): Promise<{ secreto: string; codigos: string[] }> {
  const r1 = await a.post('/api/auth/ingresar', { email, clave: claveTemporal });
  if (r1.status !== 200 || r1.body.paso !== 'alta_2fa') throw new Error('ingreso: ' + JSON.stringify(r1.body));
  const r2 = await a.post('/api/auth/2fa/alta');
  const r3 = await a.post('/api/auth/2fa/confirmar', { codigo: authenticator.generate(r2.body.secreto) });
  if (r3.status !== 200) throw new Error('confirmar: ' + JSON.stringify(r3.body));
  const r4 = await a.post('/api/auth/cambiar-clave', { actual: claveTemporal, nueva: CLAVE_NUEVA });
  if (r4.status !== 200) throw new Error('cambiar clave: ' + JSON.stringify(r4.body));
  return { secreto: r2.body.secreto, codigos: r3.body.codigosRecuperacion };
}
