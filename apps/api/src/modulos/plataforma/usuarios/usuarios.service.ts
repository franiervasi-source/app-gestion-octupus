import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq, inArray } from 'drizzle-orm';
import { asignacionesRol, codigosRecuperacion, roles, sociedades, usuarios } from '../../../db/esquema';
import { claveTemporal } from '../../../comun/cifrado';
import { ContextoCambio, DbService } from '../../../comun/db.service';
import { hashClave } from '../auth/auth.service';
import { SesionesService } from '../auth/sesiones.service';

export interface AsignacionEntrada {
  rolId: string;
  sociedadId: string | null;
}

@Injectable()
export class UsuariosService {
  constructor(
    private readonly dbs: DbService,
    private readonly sesiones: SesionesService,
  ) {}

  async listar() {
    const us = await this.dbs.db
      .select({
        id: usuarios.id,
        email: usuarios.email,
        nombre: usuarios.nombre,
        activo: usuarios.activo,
        mfaActivo: usuarios.mfaActivo,
        debeCambiarClave: usuarios.debeCambiarClave,
        bloqueadoHasta: usuarios.bloqueadoHasta,
        ultimoIngreso: usuarios.ultimoIngreso,
        creadoEl: usuarios.creadoEl,
      })
      .from(usuarios)
      .orderBy(asc(usuarios.nombre));
    const asig = await this.dbs.db
      .select({ usuarioId: asignacionesRol.usuarioId, rolId: roles.id, rol: roles.nombre, sociedadId: asignacionesRol.sociedadId, sociedad: sociedades.nombreCorto })
      .from(asignacionesRol)
      .innerJoin(roles, eq(roles.id, asignacionesRol.rolId))
      .leftJoin(sociedades, eq(sociedades.id, asignacionesRol.sociedadId));
    return us.map((u) => ({ ...u, roles: asig.filter((a) => a.usuarioId === u.id).map(({ usuarioId: _, ...r }) => r) }));
  }

  /** Crea el usuario con una clave temporal que se muestra una sola vez. */
  async crear(ctx: ContextoCambio, datos: { email: string; nombre: string; asignaciones: AsignacionEntrada[] }) {
    const clave = claveTemporal();
    const hash = await hashClave(clave);
    const usuario = await this.dbs.transaccion(ctx, async (tx) => {
      const [u] = await tx.insert(usuarios).values({ email: datos.email.trim().toLowerCase(), nombre: datos.nombre.trim(), hashClave: hash, debeCambiarClave: true }).returning({ id: usuarios.id, email: usuarios.email });
      if (datos.asignaciones.length) await tx.insert(asignacionesRol).values(datos.asignaciones.map((a) => ({ ...a, usuarioId: u.id })));
      return u;
    });
    return { ...usuario, claveTemporal: clave };
  }

  async editar(ctx: ContextoCambio, id: string, datos: { nombre?: string; activo?: boolean }) {
    if (datos.activo === false && id === ctx.usuarioId) throw new BadRequestException('No podés desactivar tu propio usuario');
    const [u] = await this.dbs.transaccion(ctx, (tx) => tx.update(usuarios).set(datos).where(eq(usuarios.id, id)).returning({ id: usuarios.id }));
    if (!u) throw new NotFoundException('Usuario inexistente');
    if (datos.activo === false) await this.sesiones.cerrarTodas(id);
    return u;
  }

  /** Reemplaza todos los roles del usuario. */
  async asignarRoles(ctx: ContextoCambio, id: string, asignaciones: AsignacionEntrada[]) {
    await this.existe(id);
    if (asignaciones.length) {
      const ids = [...new Set(asignaciones.map((a) => a.rolId))];
      const encontrados = await this.dbs.db.select({ id: roles.id }).from(roles).where(inArray(roles.id, ids));
      if (encontrados.length !== ids.length) throw new BadRequestException('Algún rol no existe');
    }
    await this.dbs.transaccion(ctx, async (tx) => {
      await tx.delete(asignacionesRol).where(eq(asignacionesRol.usuarioId, id));
      if (asignaciones.length) await tx.insert(asignacionesRol).values(asignaciones.map((a) => ({ ...a, usuarioId: id })));
    });
    return { ok: true };
  }

  async restablecerClave(ctx: ContextoCambio, id: string) {
    await this.existe(id);
    const clave = claveTemporal();
    const hash = await hashClave(clave);
    await this.dbs.transaccion(ctx, (tx) => tx.update(usuarios).set({ hashClave: hash, debeCambiarClave: true, intentosFallidos: 0, bloqueadoHasta: null }).where(eq(usuarios.id, id)));
    await this.sesiones.cerrarTodas(id);
    await this.sesiones.evento('clave_restablecida', { usuarioId: id, ip: ctx.ip ?? undefined, detalle: `por ${ctx.usuarioId}` });
    return { claveTemporal: clave };
  }

  /** Borra el 2FA: el usuario lo da de alta de nuevo en el próximo ingreso (por ejemplo, si cambió de celular). */
  async restablecer2fa(ctx: ContextoCambio, id: string) {
    await this.existe(id);
    await this.dbs.transaccion(ctx, async (tx) => {
      await tx.update(usuarios).set({ mfaActivo: false, mfaSecretoCifrado: null }).where(eq(usuarios.id, id));
      await tx.delete(codigosRecuperacion).where(eq(codigosRecuperacion.usuarioId, id));
    });
    await this.sesiones.cerrarTodas(id);
    await this.sesiones.evento('2fa_restablecido', { usuarioId: id, ip: ctx.ip ?? undefined, detalle: `por ${ctx.usuarioId}` });
    return { ok: true };
  }

  private async existe(id: string) {
    const [u] = await this.dbs.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.id, id));
    if (!u) throw new NotFoundException('Usuario inexistente');
  }
}
