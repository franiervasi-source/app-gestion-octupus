import { Module } from '@nestjs/common';
import { ProyectosController } from './proyectos.controller';

/** Proyectos y horas: proyectos, contrato mensual, capacidad, horas entregadas, cobertura, ocupación y margen real. */
@Module({ controllers: [ProyectosController] })
export class ProyectosModule {}
