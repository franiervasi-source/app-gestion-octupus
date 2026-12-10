import { Module } from '@nestjs/common';
import { VentasController } from './ventas.controller';
import { VentasService } from './ventas.service';

/** Ventas y cobranzas: clientes, plan de facturación (Gantt), comprobantes, cobros, cuenta corriente. */
@Module({ controllers: [VentasController], providers: [VentasService], exports: [VentasService] })
export class VentasModule {}
