import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './comun/config';
import { FiltroErrores } from './comun/errores.filter';

/** Configuración común de la app (la usan main.ts y los tests). */
export function configurarApp(app: INestApplication): void {
  const http = app.getHttpAdapter().getInstance();
  http.set('trust proxy', 1);
  http.disable('x-powered-by');
  // Las importaciones (extractos, Gantt) mandan miles de filas en un pedido
  (app as NestExpressApplication).useBodyParser('json', { limit: '10mb' });
  app.use(helmet());
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new FiltroErrores());
  app.enableCors({ origin: config().WEB_ORIGIN.split(','), credentials: true });
  if (config().NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('API de gestión Octupus').setVersion('0.1').build());
    SwaggerModule.setup('api/docs', app, doc);
  }
}
