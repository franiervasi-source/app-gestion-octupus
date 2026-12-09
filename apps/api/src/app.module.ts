import { Module } from '@nestjs/common';
import { ComunModule } from './comun/comun.module';
import { PlataformaModule } from './modulos/plataforma/plataforma.module';
import { SaludController } from './salud.controller';

/**
 * Módulo raíz. Cada módulo de negocio (ventas, contratos, caja, …) se suma acá
 * cuando se construye. Ver docs/adr/0001-monolito-modular.md.
 */
@Module({
  imports: [ComunModule, PlataformaModule],
  controllers: [SaludController],
})
export class AppModule {}
