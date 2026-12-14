import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { config } from '../../../comun/config';
import { Ip, Publico, SesionParcial, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';
import { MODULOS } from '../../../comun/permisos';
import { AuthService, pasoSegundoFactor } from './auth.service';
import { COOKIE_SESION, SesionesService } from './sesiones.service';

const esquemaIngreso = z.object({ email: z.string().email('Email inválido'), clave: z.string().min(1, 'Ingresá la clave') });
const esquemaCodigo = z.object({ codigo: z.string().min(6, 'Ingresá el código').max(20) });
const esquemaCambio = z.object({ actual: z.string().min(1), nueva: z.string().min(1) });

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sesiones: SesionesService,
  ) {}

  @Publico()
  @Post('ingresar')
  @HttpCode(200)
  async ingresar(@Body(new ValidarZod(esquemaIngreso)) b: z.infer<typeof esquemaIngreso>, @Ip() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { token, paso, email } = await this.auth.ingresar(b.email, b.clave, ip, req.headers['user-agent']);
    res.cookie(COOKIE_SESION, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config().NODE_ENV === 'production',
      maxAge: config().SESION_MAXIMA_MIN * 60_000,
      path: '/',
    });
    return { paso, email };
  }

  @SesionParcial()
  @Post('2fa/alta')
  @HttpCode(200)
  alta(@Usuario() u: UsuarioSesion) {
    return this.auth.iniciarAlta2fa(u.id, u.email, u.sesionId);
  }

  @SesionParcial()
  @Post('2fa/confirmar')
  @HttpCode(200)
  confirmar(@Usuario() u: UsuarioSesion, @Body(new ValidarZod(esquemaCodigo)) b: { codigo: string }, @Ip() ip: string) {
    return this.auth.confirmarAlta2fa(u.id, u.sesionId, b.codigo, ip);
  }

  /** Vuelve a mandar el código por email (como máximo uno por minuto y cinco por ingreso). */
  @SesionParcial()
  @Post('2fa/reenviar')
  @HttpCode(200)
  reenviar(@Usuario() u: UsuarioSesion, @Ip() ip: string) {
    if (u.mfaVerificada || u.segundoFactor !== 'email') throw new UnauthorizedException('No hay un código pendiente');
    return this.auth.enviarCodigoEmail(u.id, u.email, u.sesionId, ip);
  }

  @SesionParcial()
  @Post('2fa/verificar')
  @HttpCode(200)
  verificar(@Usuario() u: UsuarioSesion, @Body(new ValidarZod(esquemaCodigo)) b: { codigo: string }, @Ip() ip: string) {
    return this.auth.verificar2fa(u.id, u.sesionId, b.codigo, ip);
  }

  @SesionParcial()
  @Post('cambiar-clave')
  @HttpCode(200)
  cambiarClave(@Usuario() u: UsuarioSesion, @Body(new ValidarZod(esquemaCambio)) b: z.infer<typeof esquemaCambio>, @Ip() ip: string) {
    if (!u.mfaVerificada) throw new UnauthorizedException('Primero verificá el segundo factor');
    return this.auth.cambiarClave(u.id, u.sesionId, b.actual, b.nueva, ip);
  }

  @SesionParcial()
  @Post('salir')
  @HttpCode(200)
  async salir(@Usuario() u: UsuarioSesion, @Res({ passthrough: true }) res: Response) {
    await this.sesiones.cerrar(u.sesionId);
    res.clearCookie(COOKIE_SESION, { path: '/' });
    return { ok: true };
  }

  /** Quién soy y en qué paso estoy. Lo usa el frontend al cargar. */
  @SesionParcial()
  @Get('yo')
  yo(@Usuario() u: UsuarioSesion) {
    const paso = !u.mfaVerificada ? pasoSegundoFactor(u) : u.debeCambiarClave ? 'cambiar_clave' : 'listo';
    return { id: u.id, email: u.email, nombre: u.nombre, paso, permisos: paso === 'listo' ? u.permisos : {} };
  }

  /** Módulos que el usuario puede ver, para armar el menú. */
  @Get('navegacion')
  navegacion(@Usuario() u: UsuarioSesion) {
    const todos = Object.values(u.permisos).flat();
    return MODULOS.filter((m) => m.permisos.some((p) => todos.includes(p.codigo))).map((m) => ({
      codigo: m.codigo,
      nombre: m.nombre,
      descripcion: m.descripcion,
      estado: m.estado,
      permisos: m.permisos.map((p) => p.codigo).filter((p) => todos.includes(p)),
    }));
  }
}
