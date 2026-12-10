import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad/contabilidad.module';
import { ComprasController } from './compras.controller';
import { ComprasService } from './compras.service';

/** Compras y pagos: proveedores, facturas recibidas, órdenes de pago, IVA compras y retenciones practicadas. */
@Module({ imports: [ContabilidadModule], controllers: [ComprasController], providers: [ComprasService] })
export class ComprasModule {}
