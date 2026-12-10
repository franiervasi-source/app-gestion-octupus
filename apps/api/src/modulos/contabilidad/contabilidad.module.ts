import { Module } from '@nestjs/common';
import { ContabilidadController } from './contabilidad.controller';
import { ContabilidadService } from './contabilidad.service';

/** Contabilidad: plan de cuentas, asientos (manuales y automáticos), libro diario, mayor, sumas y saldos, IVA ventas, cierre. */
@Module({ controllers: [ContabilidadController], providers: [ContabilidadService], exports: [ContabilidadService] })
export class ContabilidadModule {}
