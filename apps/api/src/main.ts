import 'reflect-metadata';
import path from 'node:path';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { config } from './comun/config';
import { configurarApp } from './configurar-app';

async function iniciar() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });
  configurarApp(app);
  // En producción el mismo servidor entrega el frontend compilado (apps/web/dist)
  const web = process.env.WEB_DIST ?? path.join(__dirname, '../../web/dist');
  if (config().NODE_ENV === 'production') {
    app.useStaticAssets(web);
    app.getHttpAdapter().getInstance().get(/^\/(?!api\/).*/, (_req: unknown, res: { sendFile: (p: string) => void }) => res.sendFile(path.join(web, 'index.html')));
  }
  app.enableShutdownHooks();
  await app.listen(config().PORT);
  new Logger('App').log(`API escuchando en http://localhost:${config().PORT}/api`);
}

iniciar();
