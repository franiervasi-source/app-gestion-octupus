import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { costoHoraPerfil, eerrDelDeal, type Etapa, ETAPAS, PROBABILIDAD_ETAPA, type TipoLinea, validarEtapa } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService, type Tx } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { clientes, oportunidades, perfilesCosto, propuestas, propuestasLineas, unidadesNegocio } from '../../db/esquema';
import { ComercialService } from './comercial.service';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const texto = z.string().trim().optional().nullable();
const num = z.coerce.number().finite();
const esquemaOportunidad = z
  .object({
    clienteId: z.string().uuid().optional().nullable(),
    prospecto: texto,
    nombre: z.string().trim().min(2),
    unidadNegocioId: z.string().uuid().optional().nullable(),
    etapa: z.enum(ETAPAS as [Etapa, ...Etapa[]]).default('prospecto'),
    probabilidad: num.min(0).max(1).optional().nullable(),
    moneda: z.string().length(3).default('USD'),
    montoMensual: num.nonnegative().optional().nullable(),
    meses: z.coerce.number().int().min(1).max(120).optional().nullable(),
    montoUnico: num.nonnegative().optional().nullable(),
    fechaCierre: fecha.optional().nullable(),
    inicioEstimado: fecha.optional().nullable(),
    responsableId: z.string().uuid().optional().nullable(),
    referenciaCrm: texto,
    motivoPerdida: texto,
    notas: texto,
  });
const esquemaLinea = z.object({
  tipo: z.enum(['servicios', 'suscripcion', 'managed', 'producto']),
  descripcion: z.string().trim().min(1),
  perfilId: z.string().uuid().optional().nullable(),
  cantidad: num.positive().default(1),
  horas: num.nonnegative().optional().nullable(),
  costoUnitario: num.nonnegative().optional().nullable(),
  precioUnitario: num.nonnegative().optional().nullable(),
});
const esquemaPropuesta = z.object({
  moneda: z.string().length(3).default('USD'),
  tipoCambio: num.positive().default(1),
  margenObjetivo: num.min(0).max(0.95).default(0.55),
  notas: texto,
  lineas: z.array(esquemaLinea).max(200).default([]),
});
const esquemaPerfil = z.object({ nombre: z.string().trim().min(2), salario: num.positive(), porcentajeCostoCompania: num.min(0).max(3).default(0.5), adicionalRRHH: num.nonnegative().default(0), horasMes: num.positive().default(151.8), moneda: z.string().length(3).default('ARS'), vigenteDesde: fecha });
const s = (v: number | null | undefined, d = 2) => (v === null || v === undefined ? null : new Decimal(v).toFixed(d));

@ApiTags('Comercial')
@Controller('comercial')
export class ComercialController {
  constructor(
    private readonly dbs: DbService,
    private readonly comercial: ComercialService,
  ) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  private async oportunidad(u: UsuarioSesion, id: string, permiso: string) {
    const [o] = await this.dbs.db.select().from(oportunidades).where(eq(oportunidades.id, id));
    if (!o) throw new NotFoundException('Oportunidad inexistente');
    if (!tienePermiso(u, permiso, o.sociedadId)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return o;
  }

  private datos(b: Partial<z.infer<typeof esquemaOportunidad>>) {
    return { ...b, probabilidad: b.probabilidad === undefined ? undefined : s(b.probabilidad, 4), montoMensual: b.montoMensual === undefined ? undefined : s(b.montoMensual), montoUnico: b.montoUnico === undefined ? undefined : s(b.montoUnico) };
  }

  // ── Oportunidades ──
  @Get('unidades-negocio')
  @RequierePermiso('comercial:ver')
  unidades() {
    return this.dbs.db.select().from(unidadesNegocio).orderBy(asc(unidadesNegocio.nombre));
  }

  @Get('oportunidades')
  @RequierePermiso('comercial:ver')
  listar(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.comercial.listar(this.sociedad(u, soc, 'comercial:ver'));
  }

  @Post('oportunidades')
  @RequierePermiso('comercial:editar')
  async crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaOportunidad)) b: z.infer<typeof esquemaOportunidad>) {
    const sid = this.sociedad(u, soc, 'comercial:editar');
    if (!b.clienteId && !b.prospecto) throw new BadRequestException('Indicá el cliente o el nombre del prospecto');
    const e = validarEtapa(b.etapa, b.motivoPerdida);
    if (e) throw new BadRequestException(e);
    if (b.clienteId) {
      const [c] = await this.dbs.db.select().from(clientes).where(eq(clientes.id, b.clienteId));
      if (!c || c.sociedadId !== sid) throw new BadRequestException('El cliente no es de esta sociedad');
    }
    const [o] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(oportunidades).values({ ...this.datos(b), sociedadId: sid, responsableId: b.responsableId ?? u.id } as never).returning());
    return o;
  }

  @Patch('oportunidades/:id')
  @RequierePermiso('comercial:editar')
  async editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaOportunidad.partial())) b: Partial<z.infer<typeof esquemaOportunidad>>) {
    const o = await this.oportunidad(u, id, 'comercial:editar');
    if (b.clienteId) {
      const [c] = await this.dbs.db.select().from(clientes).where(eq(clientes.id, b.clienteId));
      if (!c || c.sociedadId !== o.sociedadId) throw new BadRequestException('El cliente no es de esta sociedad');
    }
    if (b.etapa) {
      const e = validarEtapa(b.etapa, b.motivoPerdida ?? o.motivoPerdida);
      if (e) throw new BadRequestException(e);
      // Al cambiar de etapa, la probabilidad vuelve a la de la etapa salvo que venga una
      if (b.etapa !== o.etapa && b.probabilidad === undefined) b.probabilidad = null;
    }
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(oportunidades).set(this.datos(b) as never).where(eq(oportunidades.id, id)).returning());
    return r;
  }

  /** Carga el deal ganado en el plan de facturación (crea el cliente si era prospecto). */
  @Post('oportunidades/:id/pasar-a-facturacion')
  @RequierePermiso('comercial:aprobar')
  async pasar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ ivaPorcentaje: num.min(0).max(1).default(0.21) }))) b: { ivaPorcentaje: number }) {
    await this.oportunidad(u, id, 'comercial:aprobar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.comercial.pasarAFacturacion(tx, id, b.ivaPorcentaje));
  }

  @Get('pipeline')
  @RequierePermiso('comercial:ver')
  pipeline(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.comercial.pipeline(this.sociedad(u, soc, 'comercial:ver'));
  }

  @Get('forecast')
  @RequierePermiso('comercial:ver')
  forecast(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    return this.comercial.forecast(this.sociedad(u, soc, 'comercial:ver'));
  }

  @Get('probabilidades')
  @RequierePermiso('comercial:ver')
  probabilidades() {
    return PROBABILIDAD_ETAPA;
  }

  // ── Propuestas ──
  @Get('oportunidades/:id/propuestas')
  @RequierePermiso('comercial:ver')
  async propuestas(@Usuario() u: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    await this.oportunidad(u, id, 'comercial:ver');
    return this.dbs.db.select().from(propuestas).where(eq(propuestas.oportunidadId, id)).orderBy(desc(propuestas.version));
  }

  private async guardarLineas(tx: Tx, propuestaId: string, lineas: z.infer<typeof esquemaLinea>[]) {
    const ids = lineas.filter((l) => l.perfilId).map((l) => l.perfilId!);
    if (ids.length && (await tx.select().from(perfilesCosto).where(inArray(perfilesCosto.id, ids))).length !== new Set(ids).size) throw new BadRequestException('Hay un perfil de costo que no existe');
    await tx.delete(propuestasLineas).where(eq(propuestasLineas.propuestaId, propuestaId));
    if (lineas.length) await tx.insert(propuestasLineas).values(lineas.map((l, i) => ({ propuestaId, orden: i + 1, tipo: l.tipo, descripcion: l.descripcion, perfilId: l.perfilId ?? null, cantidad: s(l.cantidad)!, horas: s(l.horas), costoUnitario: s(l.costoUnitario, 4), precioUnitario: s(l.precioUnitario, 4) })));
  }

  /** Nueva versión de propuesta. Sin líneas, copia las de la última versión. */
  @Post('oportunidades/:id/propuestas')
  @RequierePermiso('comercial:editar')
  async nuevaPropuesta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaPropuesta)) b: z.infer<typeof esquemaPropuesta>) {
    await this.oportunidad(u, id, 'comercial:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [ultima] = await tx.select().from(propuestas).where(eq(propuestas.oportunidadId, id)).orderBy(desc(propuestas.version)).limit(1);
      const [p] = await tx.insert(propuestas).values({ oportunidadId: id, version: (ultima?.version ?? 0) + 1, moneda: b.moneda, tipoCambio: s(b.tipoCambio, 6)!, margenObjetivo: s(b.margenObjetivo, 4)!, notas: b.notas ?? null }).returning();
      let lineas = b.lineas;
      if (!lineas.length && ultima) {
        const viejas = await tx.select().from(propuestasLineas).where(eq(propuestasLineas.propuestaId, ultima.id)).orderBy(asc(propuestasLineas.orden));
        lineas = viejas.map((l) => ({ tipo: l.tipo as TipoLinea, descripcion: l.descripcion, perfilId: l.perfilId, cantidad: Number(l.cantidad), horas: l.horas === null ? null : Number(l.horas), costoUnitario: l.costoUnitario === null ? null : Number(l.costoUnitario), precioUnitario: l.precioUnitario === null ? null : Number(l.precioUnitario) }));
      }
      await this.guardarLineas(tx, p.id, lineas);
      return p;
    });
  }

  @Get('propuestas/:id')
  @RequierePermiso('comercial:ver')
  async verPropuesta(@Usuario() u: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Query('impuestos') impuestos?: string) {
    const [p] = await this.dbs.db.select().from(propuestas).where(eq(propuestas.id, id));
    if (!p) throw new NotFoundException('Propuesta inexistente');
    const o = await this.oportunidad(u, p.oportunidadId, 'comercial:ver');
    return { ...(await this.comercial.calcular(this.comercial.db, id, Number(impuestos ?? 0) || 0)), oportunidad: { id: o.id, nombre: o.nombre, prospecto: o.prospecto, clienteId: o.clienteId, etapa: o.etapa, meses: o.meses } };
  }

  /** Guarda una propuesta en borrador (reemplaza sus líneas). */
  @Put('propuestas/:id')
  @RequierePermiso('comercial:editar')
  async guardarPropuesta(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaPropuesta)) b: z.infer<typeof esquemaPropuesta>) {
    const [p] = await this.dbs.db.select().from(propuestas).where(eq(propuestas.id, id));
    if (!p) throw new NotFoundException('Propuesta inexistente');
    await this.oportunidad(u, p.oportunidadId, 'comercial:editar');
    if (p.estado !== 'borrador') throw new BadRequestException('Solo se modifica una propuesta en borrador: creá una versión nueva');
    await this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      await tx.update(propuestas).set({ moneda: b.moneda, tipoCambio: s(b.tipoCambio, 6)!, margenObjetivo: s(b.margenObjetivo, 4)!, notas: b.notas ?? null }).where(eq(propuestas.id, id));
      await this.guardarLineas(tx, id, b.lineas);
    });
    return this.comercial.calcular(this.comercial.db, id);
  }

  /** Enviada, aceptada o rechazada. Aceptada gana la oportunidad y fija su monto con lo cotizado. */
  @Post('propuestas/:id/estado')
  @RequierePermiso('comercial:editar')
  async estado(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ estado: z.enum(['enviada', 'aceptada', 'rechazada']) }))) b: { estado: 'enviada' | 'aceptada' | 'rechazada' }) {
    const [actual] = await this.dbs.db.select().from(propuestas).where(eq(propuestas.id, id));
    if (!actual) throw new NotFoundException('Propuesta inexistente');
    const o = await this.oportunidad(u, actual.oportunidadId, 'comercial:editar');
    if (actual.estado === 'aceptada' || actual.estado === 'rechazada') throw new BadRequestException(`La propuesta ya está ${actual.estado}`);
    if (b.estado === 'aceptada' && o.etapa === 'perdida') throw new BadRequestException('La oportunidad está perdida: reabrila antes de aceptar la propuesta');
    const calc = await this.comercial.calcular(this.comercial.db, id);
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [p] = await tx.update(propuestas).set({ estado: b.estado }).where(eq(propuestas.id, id)).returning();
      // Al aceptar una versión, las demás que seguían abiertas quedan rechazadas
      if (b.estado === 'aceptada') await tx.update(propuestas).set({ estado: 'rechazada' }).where(and(eq(propuestas.oportunidadId, o.id), ne(propuestas.id, id), inArray(propuestas.estado, ['borrador', 'enviada'])));
      if (b.estado === 'enviada' && ['prospecto', 'calificada'].includes(o.etapa)) await tx.update(oportunidades).set({ etapa: 'propuesta', probabilidad: null }).where(eq(oportunidades.id, o.id));
      if (b.estado === 'aceptada') {
        // Recurrente = suscripciones + managed por mes; único = servicios profesionales + productos
        const v = calc.eerr.ventasPorTipo;
        const recurrente = new Decimal(v.suscripcion).plus(v.managed);
        const meses = o.meses ?? 12;
        await tx
          .update(oportunidades)
          .set({ etapa: 'ganada', probabilidad: null, moneda: calc.propuesta.moneda, montoMensual: recurrente.gt(0) ? recurrente.div(meses).toFixed(2) : o.montoMensual, montoUnico: new Decimal(v.servicios).plus(v.producto).gt(0) ? new Decimal(v.servicios).plus(v.producto).toFixed(2) : o.montoUnico })
          .where(eq(oportunidades.id, o.id));
      }
      return p;
    });
  }

  /** Calcula sin guardar (para ver el EERR en vivo mientras se edita). */
  @Post('calcular')
  @RequierePermiso('comercial:ver')
  async calcular(@Body(new ValidarZod(esquemaPropuesta.extend({ tasaImpuestos: num.min(0).max(1).default(0) }))) b: z.infer<typeof esquemaPropuesta> & { tasaImpuestos: number }) {
    const ids = b.lineas.filter((l) => l.perfilId).map((l) => l.perfilId!);
    const perfiles = ids.length ? await this.dbs.db.select().from(perfilesCosto).where(inArray(perfilesCosto.id, ids)) : [];
    const lineas = b.lineas.map((l) => {
      const p = perfiles.find((x) => x.id === l.perfilId);
      return { ...l, costoUnitario: p ? costoHoraPerfil(p, p.moneda !== b.moneda ? b.tipoCambio : 1).toDecimalPlaces(4).toNumber() : (l.costoUnitario ?? null) };
    });
    const e = eerrDelDeal(lineas, { margenObjetivo: b.margenObjetivo, tasaImpuestos: b.tasaImpuestos });
    return {
      lineas: lineas.map((l, i) => ({ costoUnitario: l.costoUnitario, costo: e.lineas[i].costo.toFixed(2), precio: e.lineas[i].precio.toFixed(2), margenPorcentaje: e.lineas[i].margenPorcentaje?.toNumber() ?? null })),
      eerr: { ventas: e.ventas.toFixed(2), costoDirecto: e.costoDirecto.toFixed(2), impuestos: e.impuestos.toFixed(2), contribucionMarginal: e.contribucionMarginal.toFixed(2), margenPorcentaje: e.margenPorcentaje?.toNumber() ?? null, comisionVenta: e.comisionVenta.toFixed(2), resultado: e.resultado.toFixed(2), ventasPorTipo: Object.fromEntries(Object.entries(e.ventasPorTipo).map(([k, v]) => [k, v.toFixed(2)])), costoPorTipo: Object.fromEntries(Object.entries(e.costoPorTipo).map(([k, v]) => [k, v.toFixed(2)])) },
    };
  }

  // ── Matriz de costos ──
  @Get('perfiles')
  @RequierePermiso('comercial:ver')
  async perfiles(@Query('todos') todos?: string) {
    const lista = todos === 'si' ? await this.dbs.db.select().from(perfilesCosto).orderBy(asc(perfilesCosto.nombre), desc(perfilesCosto.vigenteDesde)) : await this.comercial.perfilesVigentes(this.comercial.db);
    return lista.map((p) => ({ ...p, costoMensual: new Decimal(p.salario).times(new Decimal(1).plus(p.porcentajeCostoCompania)).plus(p.adicionalRRHH).toFixed(2), costoHora: costoHoraPerfil(p).toFixed(2) }));
  }

  /** Nueva vigencia de un perfil (o un perfil nuevo). No pisa la anterior. */
  @Post('perfiles')
  @RequierePermiso('comercial:aprobar')
  async crearPerfil(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaPerfil)) b: z.infer<typeof esquemaPerfil>) {
    const valores = { nombre: b.nombre, moneda: b.moneda, vigenteDesde: b.vigenteDesde, salario: s(b.salario)!, porcentajeCostoCompania: s(b.porcentajeCostoCompania, 4)!, adicionalRRHH: s(b.adicionalRRHH)!, horasMes: s(b.horasMes)! };
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      // Misma vigencia del mismo perfil: se corrige; otra fecha: queda como vigencia nueva
      const [ya] = await tx.select().from(perfilesCosto).where(and(sql`lower(${perfilesCosto.nombre}) = lower(${b.nombre})`, eq(perfilesCosto.vigenteDesde, b.vigenteDesde)));
      const [p] = ya ? await tx.update(perfilesCosto).set(valores).where(eq(perfilesCosto.id, ya.id)).returning() : await tx.insert(perfilesCosto).values(valores).returning();
      return p;
    });
  }

  @Patch('perfiles/:id')
  @RequierePermiso('comercial:aprobar')
  async editarPerfil(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ activo: z.boolean() }))) b: { activo: boolean }) {
    const [p] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(perfilesCosto).set(b).where(eq(perfilesCosto.id, id)).returning());
    if (!p) throw new NotFoundException('Perfil inexistente');
    return p;
  }
}
