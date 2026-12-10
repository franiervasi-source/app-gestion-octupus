import { Module } from '@nestjs/common';
import { VentasModule } from '../ventas/ventas.module';
import { CajaController } from './caja.controller';
import { TesoreriaController } from './tesoreria.controller';
import { CajaService } from './caja.service';

/** Caja y bancos (movimientos y su clasificación) y gestión (EERR, vista de accionistas). */
@Module({ imports: [VentasModule], controllers: [CajaController, TesoreriaController], providers: [CajaService], exports: [CajaService] })
export class CajaModule {}
