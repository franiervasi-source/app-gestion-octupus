import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad/contabilidad.module';
import { VentasController } from './ventas.controller';
import { VentasService } from './ventas.service';

/** Ventas y cobranzas: clientes, plan de facturación (Gantt), comprobantes, cobros, cuenta corriente. */
@Module({ imports: [ContabilidadModule], controllers: [VentasController], providers: [VentasService], exports: [VentasService] })
export class VentasModule {}
