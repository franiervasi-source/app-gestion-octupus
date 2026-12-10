import { Module } from '@nestjs/common';
import { ComercialController } from './comercial.controller';
import { ComercialService } from './comercial.service';

/** Comercial: oportunidades, pipeline, forecast, cotizador y matriz de costos. */
@Module({ controllers: [ComercialController], providers: [ComercialService] })
export class ComercialModule {}
