import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { roles, rolesPermisos } from '../../../db/esquema';
import { DbService } from '../../../comun/db.service';
import { Ip, RequierePermiso, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { esPermisoValido, MODULOS } from '../../../comun/permisos';
import { ValidarZod } from '../../../comun/zod.pipe';

const esquemaRol = z.object({
  nombre: z.string().min(2, 'Ingresá el nombre'),
  descripcion: z.string().optional().nullable(),
  permisos: z.array(z.string()).refine((ps) => ps.every(esPermisoValido), 'Hay permisos que no existen'),
});

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly dbs: DbService) {}

  /** Catálogo de módulos y permisos, para el editor de roles. */
  @Get('catalogo')
  @RequierePermiso('plataforma:roles_ver')
  catalogo() {
    return MODULOS.map(({ codigo, nombre, permisos }) => ({ codigo, nombre, permisos }));
  }

  @Get()
  @RequierePermiso('plataforma:roles_ver')
  async listar() {
    const rs = await this.dbs.db.query.roles.findMany({ with: { permisos: true }, orderBy: [asc(roles.nombre)] });
    return rs.map((r) => ({ id: r.id, nombre: r.nombre, descripcion: r.descripcion, esSistema: r.esSistema, permisos: r.permisos.map((p) => p.permiso).sort() }));
  }

  @Post()
  @RequierePermiso('plataforma:roles_editar')
  async crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaRol)) b: z.infer<typeof esquemaRol>) {
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [r] = await tx.insert(roles).values({ nombre: b.nombre, descripcion: b.descripcion }).returning({ id: roles.id });
      if (b.permisos.length) await tx.insert(rolesPermisos).values(b.permisos.map((p) => ({ rolId: r.id, permiso: p })));
      return r;
    });
  }

  /** Cambia nombre, descripción y permisos. Solo se tocan los permisos que cambian, así la auditoría muestra la diferencia. */
  @Patch(':id')
  @RequierePermiso('plataforma:roles_editar')
  async editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaRol)) b: z.infer<typeof esquemaRol>) {
    const [r] = await this.dbs.db.select().from(roles).where(eq(roles.id, id));
    if (!r) throw new BadRequestException('Rol inexistente');
    if (r.esSistema && r.nombre === 'Administrador' && !b.permisos.includes('plataforma:roles_editar')) {
      throw new BadRequestException('El rol Administrador no puede perder el permiso de editar roles');
    }
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      await tx.update(roles).set({ nombre: b.nombre, descripcion: b.descripcion }).where(eq(roles.id, id));
      const actuales = (await tx.select().from(rolesPermisos).where(eq(rolesPermisos.rolId, id))).map((p) => p.permiso);
      const quitar = actuales.filter((p) => !b.permisos.includes(p));
      const agregar = b.permisos.filter((p) => !actuales.includes(p));
      for (const p of quitar) await tx.delete(rolesPermisos).where(and(eq(rolesPermisos.rolId, id), eq(rolesPermisos.permiso, p)));
      if (agregar.length) await tx.insert(rolesPermisos).values(agregar.map((p) => ({ rolId: id, permiso: p })));
      return { id, agregados: agregar, quitados: quitar };
    });
  }
}
