import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';

export interface UsuarioSesion {
  id: string;
  email: string;
  nombre: string;
  sesionId: string;
  mfaVerificada: boolean;
  debeCambiarClave: boolean;
  mfaActivo: boolean;
  segundoFactor: string;
  /** permisos por sociedad; la clave "*" vale para todas las sociedades */
  permisos: Record<string, string[]>;
}

export interface RequestConUsuario extends Request {
  usuario?: UsuarioSesion;
}

export const PUBLICO = 'publico';
/** La ruta no requiere sesión. */
export const Publico = () => SetMetadata(PUBLICO, true);

export const SESION_PARCIAL = 'sesion_parcial';
/** La ruta acepta una sesión que todavía no pasó el 2FA o debe cambiar la clave. */
export const SesionParcial = () => SetMetadata(SESION_PARCIAL, true);

export const PERMISO = 'permiso';
/** Exige el permiso en alguna sociedad (o en todas). */
export const RequierePermiso = (permiso: string) => SetMetadata(PERMISO, permiso);

export const Usuario = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<RequestConUsuario>().usuario);

export const Ip = createParamDecorator((_: unknown, ctx: ExecutionContext) => ipDe(ctx.switchToHttp().getRequest<Request>()));

export function ipDe(req: Request): string {
  return (req.ip ?? req.socket.remoteAddress ?? '').replace('::ffff:', '');
}

export function tienePermiso(u: UsuarioSesion, permiso: string, sociedadId?: string): boolean {
  if (u.permisos['*']?.includes(permiso)) return true;
  if (sociedadId) return !!u.permisos[sociedadId]?.includes(permiso);
  return Object.values(u.permisos).some((ps) => ps.includes(permiso));
}

/** Sociedad elegida en el selector (encabezado X-Sociedad). undefined = todas. */
export const SociedadElegida = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const v = ctx.switchToHttp().getRequest<Request>().headers['x-sociedad'];
  return typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
});
