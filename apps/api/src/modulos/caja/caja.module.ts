import { Module } from '@nestjs/common';
import { VentasModule } from '../ventas/ventas.module';
import { CajaController } from './caja.controller';
import { TesoreriaController } from './tesoreria.controller';
import { CajaService } from './caja.service';
import { ErpController } from './erp.controller';
import { ErpService } from './erp.service';

/** Caja y bancos (movimientos y su clasificación) y gestión (EERR, vista de accionistas). */
@Module({ imports: [VentasModule], controllers: [CajaController, TesoreriaController, ErpController], providers: [CajaService, ErpService], exports: [CajaService, ErpService] })
export class CajaModule {}
