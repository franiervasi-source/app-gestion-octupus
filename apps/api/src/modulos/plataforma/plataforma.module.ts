import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth/auth.controller';
import { AutenticacionGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { SesionesService } from './auth/sesiones.service';
import { AuditoriaController } from './auditoria/auditoria.controller';
import { InicioController } from './inicio/inicio.controller';
import { RolesController } from './roles/roles.controller';
import { SociedadesController } from './sociedades/sociedades.controller';
import { TipoCambioController } from './tipo-cambio/tipo-cambio.controller';
import { UsuariosController } from './usuarios/usuarios.controller';
import { UsuariosService } from './usuarios/usuarios.service';

/** Plataforma: usuarios, roles, 2FA, auditoría, sociedades, monedas y tipo de cambio. */
@Module({
  controllers: [AuthController, UsuariosController, RolesController, SociedadesController, TipoCambioController, AuditoriaController, InicioController],
  providers: [SesionesService, AuthService, UsuariosService, { provide: APP_GUARD, useClass: AutenticacionGuard }],
  exports: [SesionesService],
})
export class PlataformaModule {}
