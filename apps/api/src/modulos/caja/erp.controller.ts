import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { erpCuentas } from '../../db/esquema';
import { ErpService } from './erp.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const texto = z.union([z.string(), z.number()]).transform((v) => String(v).trim()).optional().nullable();
const importe = z.coerce.number().finite().default(0);
const esquemaDiario = z.object({
  archivo: z.string().max(200).optional().nullable(),
  lineas: z
    .array(z.object({ fecha, asiento: z.coerce.number().int(), cuenta: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1)), descripcion: z.string().trim().default(''), debe: importe, haber: importe, tipo: texto, concepto: texto, comprobante: texto, numero: texto, departamento: texto, razonSocial: texto }))
    .min(1)
    .max(100000),
});
const esquemaIva = z.object({
  libro: z.enum(['ventas', 'compras']),
  archivo: z.string().max(200).optional().nullable(),
  filas: z.array(z.object({ fecha, comprobante: texto, letra: texto, numero: texto, razonSocial: texto, condicionIva: texto, cuit: texto, gravado: importe, noGravado: importe, iva: importe, retIva: importe, percIva: importe, otros: importe, total: importe })).min(1).max(20000),
});
const esquemaCuenta = z.object({ categoria: z.string().trim().min(2).nullable(), subcategoria: z.string().trim().min(1).nullable().optional(), orden: z.coerce.number().int().optional() });

/** Contabilidad exportada del ERP: libro diario y libros IVA, para el EERR contable. */
@ApiTags('Contabilidad del ERP')
@Controller('erp')
export class ErpController {
  constructor(
    private readonly dbs: DbService,
    private readonly erp: ErpService,
  ) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha: la contabilidad del ERP es de cada sociedad');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  @Post('diario')
  @RequierePermiso('contabilidad:editar')
  importarDiario(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaDiario)) b: z.infer<typeof esquemaDiario>) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.erp.importarDiario(tx, s, b.archivo ?? null, b.lineas));
  }

  @Post('iva')
  @RequierePermiso('contabilidad:editar')
  importarIva(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaIva)) b: z.infer<typeof esquemaIva>) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.erp.importarIva(tx, s, b.libro, b.archivo ?? null, b.filas));
  }

  @Get('cuentas')
  @RequierePermiso('contabilidad:ver')
  cuentas(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.erp.cuentas(this.sociedad(u, soc, 'contabilidad:ver'));
  }

  /** Cambia en qué categoría y renglón del EERR cae una cuenta del ERP (null = no va al EERR). */
  @Patch('cuentas/:id')
  @RequierePermiso('contabilidad:editar')
  async editarCuenta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaCuenta)) b: z.infer<typeof esquemaCuenta>) {
    const s = this.sociedad(u, soc, 'contabilidad:editar');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(erpCuentas).set(b).where(and(eq(erpCuentas.id, id), eq(erpCuentas.sociedadId, s))).returning());
    if (!r) throw new NotFoundException('Cuenta inexistente');
    return r;
  }

  @Get('importaciones')
  @RequierePermiso('contabilidad:ver')
  importaciones(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.erp.importaciones(this.sociedad(u, soc, 'contabilidad:ver'));
  }

  @Get('iva')
  @RequierePermiso('contabilidad:ver')
  iva(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ libro: z.enum(['ventas', 'compras']), anio: z.coerce.number().int().min(2000).max(2100) }))) q: { libro: 'ventas' | 'compras'; anio: number }) {
    return this.erp.iva(this.sociedad(u, soc, 'contabilidad:ver'), q.libro, q.anio);
  }
}
