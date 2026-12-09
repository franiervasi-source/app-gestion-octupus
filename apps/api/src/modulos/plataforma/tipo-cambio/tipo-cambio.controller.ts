import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { cotizaciones, tiposCotizacion } from '../../../db/esquema';
import { DbService } from '../../../comun/db.service';
import { Ip, RequierePermiso, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const esquemaCotizacion = z.object({
  fecha,
  moneda: z.string().length(3),
  monedaBase: z.string().length(3),
  tipo: z.string().min(2),
  valor: z.coerce.number().positive('El valor debe ser mayor a cero'),
  fuente: z.string().optional().nullable(),
});
const esquemaLote = z.object({ cotizaciones: z.array(esquemaCotizacion).min(1).max(5000) });
const esquemaFiltro = z.object({ moneda: z.string().length(3).default('USD'), monedaBase: z.string().length(3).default('ARS'), tipo: z.string().optional(), desde: fecha.optional(), hasta: fecha.optional() });
const esquemaVigente = z.object({ moneda: z.string().length(3), monedaBase: z.string().length(3), tipo: z.string(), fecha });

@ApiTags('Tipo de cambio')
@Controller('tipo-cambio')
export class TipoCambioController {
  constructor(private readonly dbs: DbService) {}

  @Get('tipos')
  tipos() {
    return this.dbs.db.select().from(tiposCotizacion).orderBy(asc(tiposCotizacion.codigo));
  }

  /** Serie histórica para la tabla y el gráfico de evolución. */
  @Get()
  @RequierePermiso('plataforma:tipo_cambio_ver')
  listar(@Query(new ValidarZod(esquemaFiltro)) f: z.infer<typeof esquemaFiltro>) {
    return this.dbs.db
      .select()
      .from(cotizaciones)
      .where(and(eq(cotizaciones.moneda, f.moneda), eq(cotizaciones.monedaBase, f.monedaBase), f.tipo ? eq(cotizaciones.tipo, f.tipo) : undefined, f.desde ? gte(cotizaciones.fecha, f.desde) : undefined, f.hasta ? lte(cotizaciones.fecha, f.hasta) : undefined))
      .orderBy(asc(cotizaciones.fecha), asc(cotizaciones.tipo));
  }

  /** La cotización que rige en una fecha: la última anterior o igual. Cualquier usuario con sesión la puede consultar. */
  @Get('vigente')
  async vigente(@Query(new ValidarZod(esquemaVigente)) f: z.infer<typeof esquemaVigente>) {
    const [c] = await this.dbs.db
      .select()
      .from(cotizaciones)
      .where(and(eq(cotizaciones.moneda, f.moneda), eq(cotizaciones.monedaBase, f.monedaBase), eq(cotizaciones.tipo, f.tipo), lte(cotizaciones.fecha, f.fecha)))
      .orderBy(desc(cotizaciones.fecha))
      .limit(1);
    return c ?? null;
  }

  /** Carga una o muchas cotizaciones (por ejemplo, pegadas desde un Excel). Si ya existe la de esa fecha y tipo, se actualiza y queda auditado. */
  @Post()
  @RequierePermiso('plataforma:tipo_cambio_editar')
  async cargar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaLote)) b: z.infer<typeof esquemaLote>) {
    const filas = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) =>
      tx
        .insert(cotizaciones)
        .values(b.cotizaciones.map((c) => ({ ...c, valor: String(c.valor) })))
        .onConflictDoUpdate({
          target: [cotizaciones.fecha, cotizaciones.moneda, cotizaciones.monedaBase, cotizaciones.tipo],
          set: { valor: sql`excluded.valor`, fuente: sql`excluded.fuente` },
        })
        .returning({ id: cotizaciones.id }),
    );
    return { cargadas: filas.length };
  }
}
