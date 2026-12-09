import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Ip, RequierePermiso, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';
import { UsuariosService } from './usuarios.service';

const asignacion = z.object({ rolId: z.string().uuid(), sociedadId: z.string().uuid().nullable() });
const esquemaCrear = z.object({ email: z.string().email('Email inválido'), nombre: z.string().min(2, 'Ingresá el nombre'), asignaciones: z.array(asignacion).default([]) });
const esquemaEditar = z.object({ nombre: z.string().min(2).optional(), activo: z.boolean().optional() });
const esquemaRoles = z.object({ asignaciones: z.array(asignacion) });

@ApiTags('Usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly servicio: UsuariosService) {}

  @Get()
  @RequierePermiso('plataforma:usuarios_ver')
  listar() {
    return this.servicio.listar();
  }

  @Post()
  @RequierePermiso('plataforma:usuarios_editar')
  crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaCrear)) b: z.infer<typeof esquemaCrear>) {
    return this.servicio.crear({ usuarioId: u.id, ip }, b);
  }

  @Patch(':id')
  @RequierePermiso('plataforma:usuarios_editar')
  editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaEditar)) b: z.infer<typeof esquemaEditar>) {
    return this.servicio.editar({ usuarioId: u.id, ip }, id, b);
  }

  @Put(':id/roles')
  @RequierePermiso('plataforma:usuarios_editar')
  roles(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaRoles)) b: z.infer<typeof esquemaRoles>) {
    return this.servicio.asignarRoles({ usuarioId: u.id, ip }, id, b.asignaciones);
  }

  @Post(':id/restablecer-clave')
  @RequierePermiso('plataforma:usuarios_editar')
  restablecerClave(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.restablecerClave({ usuarioId: u.id, ip }, id);
  }

  @Post(':id/restablecer-2fa')
  @RequierePermiso('plataforma:usuarios_editar')
  restablecer2fa(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.restablecer2fa({ usuarioId: u.id, ip }, id);
  }
}
