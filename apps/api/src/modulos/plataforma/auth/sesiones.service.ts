import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { asignacionesRol, eventosSeguridad, rolesPermisos, sesiones, usuarios } from '../../../db/esquema';
import { config } from '../../../comun/config';
import { DbService } from '../../../comun/db.service';
import { sha256, tokenAleatorio } from '../../../comun/cifrado';
import type { UsuarioSesion } from '../../../comun/decoradores';

export const COOKIE_SESION = 'octupus_sesion';

@Injectable()
export class SesionesService {
  constructor(private readonly dbs: DbService) {}

  /** Crea una sesión y devuelve el token en claro (solo va en la cookie; en la base queda su hash). */
  async crear(usuarioId: string, ip: string, userAgent: string | undefined): Promise<string> {
    const token = tokenAleatorio();
    await this.dbs.db.insert(sesiones).values({
      tokenHash: sha256(token),
      usuarioId,
      ip,
      userAgent: userAgent?.slice(0, 300),
      expiraEl: new Date(Date.now() + config().SESION_MAXIMA_MIN * 60_000),
    });
    return token;
  }

  /** Valida el token: no cerrada, no vencida y con actividad reciente. Actualiza la última actividad. */
  async validar(token: string | undefined): Promise<UsuarioSesion | null> {
    if (!token) return null;
    const limiteInactividad = new Date(Date.now() - config().SESION_INACTIVIDAD_MIN * 60_000);
    const [fila] = await this.dbs.db
      .select({ sesion: sesiones, usuario: usuarios })
      .from(sesiones)
      .innerJoin(usuarios, eq(usuarios.id, sesiones.usuarioId))
      .where(and(eq(sesiones.tokenHash, sha256(token)), isNull(sesiones.cerradaEl), gt(sesiones.expiraEl, new Date()), gt(sesiones.ultimaActividad, limiteInactividad), eq(usuarios.activo, true)));
    if (!fila) return null;
    if (Date.now() - fila.sesion.ultimaActividad.getTime() > 60_000) {
      await this.dbs.db.update(sesiones).set({ ultimaActividad: new Date() }).where(eq(sesiones.id, fila.sesion.id));
    }
    return {
      id: fila.usuario.id,
      email: fila.usuario.email,
      nombre: fila.usuario.nombre,
      sesionId: fila.sesion.id,
      mfaVerificada: fila.sesion.mfaVerificada,
      mfaActivo: fila.usuario.mfaActivo,
      segundoFactor: fila.usuario.segundoFactor,
      debeCambiarClave: fila.usuario.debeCambiarClave,
      permisos: await this.permisosDe(fila.usuario.id),
    };
  }

  async permisosDe(usuarioId: string): Promise<Record<string, string[]>> {
    const filas = await this.dbs.db
      .select({ sociedadId: asignacionesRol.sociedadId, permiso: rolesPermisos.permiso })
      .from(asignacionesRol)
      .innerJoin(rolesPermisos, eq(rolesPermisos.rolId, asignacionesRol.rolId))
      .where(eq(asignacionesRol.usuarioId, usuarioId));
    const r: Record<string, string[]> = {};
    for (const f of filas) {
      const k = f.sociedadId ?? '*';
      (r[k] ??= []).includes(f.permiso) || r[k].push(f.permiso);
    }
    return r;
  }

  async marcarMfaVerificada(sesionId: string): Promise<void> {
    await this.dbs.db.update(sesiones).set({ mfaVerificada: true, mfaSecretoAlta: null }).where(eq(sesiones.id, sesionId));
  }

  async cerrar(sesionId: string): Promise<void> {
    await this.dbs.db.update(sesiones).set({ cerradaEl: new Date() }).where(eq(sesiones.id, sesionId));
  }

  async cerrarTodas(usuarioId: string, excepto?: string): Promise<void> {
    await this.dbs.db
      .update(sesiones)
      .set({ cerradaEl: new Date() })
      .where(and(eq(sesiones.usuarioId, usuarioId), isNull(sesiones.cerradaEl), excepto ? sql`${sesiones.id} <> ${excepto}` : undefined));
  }

  async evento(tipo: string, datos: { usuarioId?: string | null; email?: string; detalle?: string; ip?: string }): Promise<void> {
    await this.dbs.db.insert(eventosSeguridad).values({ tipo, usuarioId: datos.usuarioId ?? null, email: datos.email, detalle: datos.detalle, ip: datos.ip });
  }
}
