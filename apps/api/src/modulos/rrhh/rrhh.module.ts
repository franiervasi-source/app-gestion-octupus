import { Module } from '@nestjs/common';
import { RrhhController } from './rrhh.controller';

/** Recursos humanos: legajos, sueldos, licencias, vacaciones y novedades de liquidación. */
@Module({ controllers: [RrhhController] })
export class RrhhModule {}
