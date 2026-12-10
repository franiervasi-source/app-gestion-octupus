import { Module } from '@nestjs/common';
import { ComercialModule } from './modulos/comercial/comercial.module';
import { ComunModule } from './comun/comun.module';
import { PlataformaModule } from './modulos/plataforma/plataforma.module';
import { CajaModule } from './modulos/caja/caja.module';
import { ComprasModule } from './modulos/compras/compras.module';
import { ProyectosModule } from './modulos/proyectos/proyectos.module';
import { RrhhModule } from './modulos/rrhh/rrhh.module';
import { ContabilidadModule } from './modulos/contabilidad/contabilidad.module';
import { VentasModule } from './modulos/ventas/ventas.module';
import { SaludController } from './salud.controller';

/**
 * Módulo raíz. Cada módulo de negocio (ventas, contratos, caja, …) se suma acá
 * cuando se construye. Ver docs/adr/0001-monolito-modular.md.
 */
@Module({
  imports: [ComunModule, PlataformaModule, VentasModule, ContabilidadModule, CajaModule, ComprasModule, ProyectosModule, RrhhModule, ComercialModule],
  controllers: [SaludController],
})
export class AppModule {}
