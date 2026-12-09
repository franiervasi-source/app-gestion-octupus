import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, desc, eq, gte, isNotNull, lt, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { auditoria, eventosSeguridad, usuarios } from '../../../db/esquema';
import { DbService } from '../../../comun/db.service';
import { Ip, RequierePermiso, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';

const esquemaFiltro = z.object({
  tabla: z.string().optional(),
  registroId: z.string().optional(),
  usuarioId: z.string().uuid().optional(),
  desde: z.string().optional(),
  hasta: z.string().optional(),
  antesDe: z.coerce.number().int().optional(), // paginación por id
  incluirSistema: z.enum(['si', 'no']).default('no'), // cambios sin usuario: carga inicial y procesos automáticos
  limite: z.coerce.number().int().min(1).max(200).default(50),
});

/** Nombres legibles de las tablas para mostrar en la pantalla de auditoría. */
export const NOMBRES_TABLAS: Record<string, string> = {
  monedas: 'Monedas',
  sociedades: 'Sociedades',
  accionistas: 'Accionistas',
  participaciones: 'Participaciones',
  tipos_cotizacion: 'Tipos de cotización',
  cotizaciones: 'Tipo de cambio',
  usuarios: 'Usuarios',
  roles: 'Roles',
  roles_permisos: 'Permisos de roles',
  asignaciones_rol: 'Roles de usuarios',
};

@ApiTags('Auditoría')
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly dbs: DbService) {}

  @Get()
  @RequierePermiso('plataforma:auditoria_ver')
  async listar(@Query(new ValidarZod(esquemaFiltro)) f: z.infer<typeof esquemaFiltro>) {
    const filas = await this.dbs.db
      .select({ registro: auditoria, usuario: usuarios.nombre })
      .from(auditoria)
      .leftJoin(usuarios, eq(usuarios.id, auditoria.usuarioId))
      .where(
        and(
          f.tabla ? eq(auditoria.tabla, f.tabla) : undefined,
          f.registroId ? eq(auditoria.registroId, f.registroId) : undefined,
          f.usuarioId ? eq(auditoria.usuarioId, f.usuarioId) : undefined,
          f.desde ? gte(auditoria.fecha, new Date(f.desde)) : undefined,
          f.hasta ? lte(auditoria.fecha, new Date(f.hasta + 'T23:59:59')) : undefined,
          f.antesDe ? lt(auditoria.id, f.antesDe) : undefined,
          f.incluirSistema === 'no' ? isNotNull(auditoria.usuarioId) : undefined,
        ),
      )
      .orderBy(desc(auditoria.id))
      .limit(f.limite);
    return filas.map((x) => ({ ...x.registro, tablaNombre: NOMBRES_TABLAS[x.registro.tabla] ?? x.registro.tabla, usuario: x.usuario ?? 'Sistema' }));
  }

  /** Deshace un cambio. Genera un cambio nuevo que también queda auditado. */
  @Post(':id/revertir')
  @RequierePermiso('plataforma:auditoria_revertir')
  async revertir(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseIntPipe) id: number, @Body(new ValidarZod(z.object({ forzar: z.boolean().default(false) }))) b: { forzar: boolean }) {
    const r = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.execute<{ nuevo: number | null }>(sql`select revertir_cambio(${id}, ${b.forzar}) as nuevo`));
    return { ok: true, cambioGenerado: r.rows[0]?.nuevo ?? null };
  }

  @Get('seguridad')
  @RequierePermiso('plataforma:auditoria_ver')
  seguridad(@Query(new ValidarZod(z.object({ limite: z.coerce.number().int().min(1).max(500).default(100) }))) f: { limite: number }) {
    return this.dbs.db.select().from(eventosSeguridad).orderBy(desc(eventosSeguridad.id)).limit(f.limite);
  }
}
