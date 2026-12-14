import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISO, PUBLICO, RequestConUsuario, SESION_PARCIAL, tienePermiso } from '../../../comun/decoradores';
import { pasoSegundoFactor } from './auth.service';
import { COOKIE_SESION, SesionesService } from './sesiones.service';

const METODOS_QUE_ESCRIBEN = ['POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * Guard global. Para cada pedido:
 * 1) protección CSRF: las escrituras deben traer el encabezado X-Octupus (un formulario de otro sitio no puede ponerlo);
 * 2) sesión válida, con 2FA verificado y clave definitiva (salvo rutas @SesionParcial);
 * 3) permiso pedido por @RequierePermiso, en la sociedad del encabezado X-Sociedad si viene.
 */
@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sesiones: SesionesService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestConUsuario>();
    if (METODOS_QUE_ESCRIBEN.includes(req.method) && req.headers['x-octupus'] !== '1') {
      throw new ForbiddenException('Pedido rechazado: falta el encabezado de la aplicación');
    }
    const meta = <T>(clave: string) => this.reflector.getAllAndOverride<T>(clave, [ctx.getHandler(), ctx.getClass()]);
    if (meta<boolean>(PUBLICO)) return true;

    const usuario = await this.sesiones.validar(req.cookies?.[COOKIE_SESION]);
    if (!usuario) throw new UnauthorizedException('Tu sesión venció. Volvé a ingresar.');
    req.usuario = usuario;

    if (!meta<boolean>(SESION_PARCIAL)) {
      if (!usuario.mfaVerificada) throw new UnauthorizedException({ mensaje: 'Falta verificar el segundo factor', paso: pasoSegundoFactor(usuario) });
      if (usuario.debeCambiarClave) throw new ForbiddenException({ mensaje: 'Tenés que cambiar tu clave', paso: 'cambiar_clave' });
    }

    const permiso = meta<string>(PERMISO);
    if (permiso) {
      const sociedad = typeof req.headers['x-sociedad'] === 'string' ? req.headers['x-sociedad'] : undefined;
      if (!tienePermiso(usuario, permiso, sociedad)) throw new ForbiddenException('No tenés permiso para esta acción');
    }
    return true;
  }
}
