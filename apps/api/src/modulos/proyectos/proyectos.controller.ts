import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { cobertura, costoHoraTeorico, emparejarPersona, margenProyecto, ocupacion, PARAMETROS_POR_DEFECTO, sueldoVigente } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService, type Tx } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { capacidad, clientes, comprobantes, cuotas, cuotasComprobantes, empleados, horasContratadas, horasImputadas, proyectos, sueldos, unidadesNegocio } from '../../db/esquema';

const periodo = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Mes AAAA-MM').transform((p) => `${p.slice(0, 7)}-01`);
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const texto = z.string().trim().optional().nullable();
const horas = z.coerce.number().min(0).max(1000);
const esquemaProyecto = z.object({
  codigo: z.string().trim().min(2),
  tipo: z.enum(['cliente', 'id', 'estructura']).default('cliente'),
  clienteId: z.string().uuid().optional().nullable(),
  servicioId: z.string().uuid().optional().nullable(),
  unidadNegocioId: z.string().uuid().optional().nullable(),
  detalle: texto,
  pais: texto,
  modalidad: texto,
  inicio: fecha.optional().nullable(),
  fin: fecha.optional().nullable(),
  horasMensuales: horas.optional().nullable(),
  activo: z.boolean().default(true),
});
const filaReporte = z.object({ periodo, recurso: z.string().optional().nullable(), proyecto: z.string().optional().nullable(), cliente: z.string().optional().nullable(), pais: z.string().optional().nullable(), unidad: z.string().optional().nullable(), tipo: z.string().optional().nullable(), detalle: z.string().optional().nullable(), horas: z.coerce.number() });
const esquemaImportar = z.object({ entregadas: z.array(filaReporte).max(20000).default([]), contratadas: z.array(filaReporte).max(5000).default([]), capacidad: z.array(filaReporte).max(10000).default([]) });
const s2 = (n: number) => new Decimal(n).toFixed(2);
const tipoNormal = (t?: string | null) => (/^i\+?d|investig/i.test(t ?? '') ? 'id' : /estructura/i.test(t ?? '') ? 'estructura' : 'cliente');

@ApiTags('Proyectos y horas')
@Controller('proyectos')
export class ProyectosController {
  constructor(private readonly dbs: DbService) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  // ── Unidades de negocio ──
  @Get('unidades')
  unidades() {
    return this.dbs.db.select().from(unidadesNegocio).orderBy(asc(unidadesNegocio.nombre));
  }

  @Post('unidades')
  @RequierePermiso('proyectos:editar')
  async crearUnidad(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(z.object({ nombre: z.string().trim().min(2), sigla: texto }))) b: { nombre: string; sigla?: string | null }) {
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(unidadesNegocio).values(b).returning());
    return r;
  }

  // ── Proyectos ──
  @Get()
  @RequierePermiso('proyectos:ver')
  async listar(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'proyectos:ver');
    const ps = await this.dbs.db.select({ p: proyectos, cliente: clientes.nombre }).from(proyectos).leftJoin(clientes, eq(clientes.id, proyectos.clienteId)).where(eq(proyectos.sociedadId, s)).orderBy(asc(proyectos.codigo));
    return ps.map((x) => ({ ...x.p, cliente: x.cliente }));
  }

  @Post()
  @RequierePermiso('proyectos:editar')
  async crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaProyecto)) b: z.infer<typeof esquemaProyecto>) {
    const s = this.sociedad(u, soc, 'proyectos:editar');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(proyectos).values({ ...b, sociedadId: s, horasMensuales: b.horasMensuales == null ? null : s2(b.horasMensuales) }).returning());
    return r;
  }

  @Patch(':id')
  @RequierePermiso('proyectos:editar')
  async editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaProyecto.partial())) b: Partial<z.infer<typeof esquemaProyecto>>) {
    const [p] = await this.dbs.db.select().from(proyectos).where(eq(proyectos.id, id));
    if (!p) throw new NotFoundException('Proyecto inexistente');
    this.sociedad(u, p.sociedadId, 'proyectos:editar');
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(proyectos).set({ ...b, horasMensuales: b.horasMensuales === undefined ? undefined : b.horasMensuales === null ? null : s2(b.horasMensuales) }).where(eq(proyectos.id, id)).returning());
    return r;
  }

  @Put(':id/horas-contratadas')
  @RequierePermiso('proyectos:editar')
  async contratar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(z.object({ periodo, horas }))) b: { periodo: string; horas: number }) {
    const [p] = await this.dbs.db.select().from(proyectos).where(eq(proyectos.id, id));
    if (!p) throw new NotFoundException('Proyecto inexistente');
    this.sociedad(u, p.sociedadId, 'proyectos:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(horasContratadas).values({ proyectoId: id, periodo: b.periodo, horas: s2(b.horas) }).onConflictDoUpdate({ target: [horasContratadas.proyectoId, horasContratadas.periodo], set: { horas: s2(b.horas) } }).returning());
  }

  // ── Horas ──
  /** Carga o corrige las horas de una persona en un proyecto y mes (0 = borrar). */
  @Put('horas')
  @RequierePermiso('proyectos:editar')
  async imputar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ empleadoId: z.string().uuid(), proyectoId: z.string().uuid(), periodo, horas, nota: texto }))) b: { empleadoId: string; proyectoId: string; periodo: string; horas: number; nota?: string | null }) {
    const s = this.sociedad(u, soc, 'proyectos:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [p] = await tx.select().from(proyectos).where(eq(proyectos.id, b.proyectoId));
      const [e] = await tx.select().from(empleados).where(eq(empleados.id, b.empleadoId));
      if (!p || p.sociedadId !== s || !e || e.sociedadId !== s) throw new BadRequestException('Proyecto o persona de otra sociedad');
      await this.guardarHoras(tx, b.empleadoId, b.proyectoId, b.periodo, b.horas, b.nota ?? null);
      return { ok: true };
    });
  }

  private async guardarHoras(tx: Tx, empleadoId: string, proyectoId: string, per: string, h: number, nota: string | null) {
    if (h === 0) {
      await tx.delete(horasImputadas).where(and(eq(horasImputadas.empleadoId, empleadoId), eq(horasImputadas.proyectoId, proyectoId), eq(horasImputadas.periodo, per)));
      return;
    }
    await tx.insert(horasImputadas).values({ empleadoId, proyectoId, periodo: per, horas: s2(h), nota }).onConflictDoUpdate({ target: [horasImputadas.empleadoId, horasImputadas.proyectoId, horasImputadas.periodo], set: { horas: s2(h), nota } });
  }

  @Put('capacidad')
  @RequierePermiso('proyectos:editar')
  async fijarCapacidad(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(z.object({ empleadoId: z.string().uuid(), periodo, horas, unidadNegocioId: z.string().uuid().optional().nullable() }))) b: { empleadoId: string; periodo: string; horas: number; unidadNegocioId?: string | null }) {
    const s = this.sociedad(u, soc, 'proyectos:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const [e] = await tx.select().from(empleados).where(eq(empleados.id, b.empleadoId));
      if (!e || e.sociedadId !== s) throw new BadRequestException('Persona de otra sociedad');
      await tx.delete(capacidad).where(and(eq(capacidad.empleadoId, b.empleadoId), eq(capacidad.periodo, b.periodo)));
      if (b.horas > 0) await tx.insert(capacidad).values({ empleadoId: b.empleadoId, periodo: b.periodo, horas: s2(b.horas), unidadNegocioId: b.unidadNegocioId ?? null, tipo: 'total' });
      return { ok: true };
    });
  }

  /**
   * Importa el Excel de reporte de proyectos (hojas Hs entregadas, Hs Contratadas y Capacity):
   * crea los proyectos y unidades que falten y empareja cada recurso con su legajo.
   */
  @Post('importar')
  @RequierePermiso('proyectos:editar')
  importar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaImportar)) b: z.infer<typeof esquemaImportar>) {
    const s = this.sociedad(u, soc, 'proyectos:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const res = { proyectosNuevos: 0, horas: 0, contratadas: 0, capacidad: 0, sinLegajo: [] as string[] };
      const emps = await tx.select({ id: empleados.id, nombre: empleados.nombre }).from(empleados).where(eq(empleados.sociedadId, s));
      const clis = await tx.select().from(clientes).where(eq(clientes.sociedadId, s));
      const uns = new Map((await tx.select().from(unidadesNegocio)).map((x) => [x.nombre.toLowerCase(), x.id]));
      const provs = new Map((await tx.select().from(proyectos).where(eq(proyectos.sociedadId, s))).map((p) => [p.codigo.toLowerCase(), p.id]));
      const unidad = async (n?: string | null) => {
        const nombre = (n ?? '').trim().replace(/^data$/i, 'Data Analytics').replace(/^power platform$/i, 'Power Platforms');
        if (!nombre || /definir/i.test(nombre)) return null;
        if (!uns.has(nombre.toLowerCase())) uns.set(nombre.toLowerCase(), (await tx.insert(unidadesNegocio).values({ nombre }).returning())[0].id);
        return uns.get(nombre.toLowerCase())!;
      };
      const proyecto = async (f: z.infer<typeof filaReporte>) => {
        const codigo = (f.proyecto ?? '').trim();
        if (!codigo) return null;
        if (!provs.has(codigo.toLowerCase())) {
          const cliente = clis.find((c) => c.nombre.toLowerCase() === (f.cliente ?? '').trim().toLowerCase());
          const [p] = await tx.insert(proyectos).values({ sociedadId: s, codigo, tipo: tipoNormal(f.tipo ?? codigo), clienteId: cliente?.id ?? null, unidadNegocioId: await unidad(f.unidad), detalle: f.detalle ?? null, pais: f.pais ?? null }).returning();
          provs.set(codigo.toLowerCase(), p.id);
          res.proyectosNuevos++;
        }
        return provs.get(codigo.toLowerCase())!;
      };
      const persona = (r?: string | null) => {
        const e = emparejarPersona(r ?? '', emps);
        if (!e && r && !res.sinLegajo.includes(r.trim())) res.sinLegajo.push(r.trim());
        return e;
      };
      for (const f of b.contratadas) {
        const p = await proyecto(f);
        if (!p || !f.horas) continue;
        await tx.insert(horasContratadas).values({ proyectoId: p, periodo: f.periodo, horas: s2(f.horas) }).onConflictDoUpdate({ target: [horasContratadas.proyectoId, horasContratadas.periodo], set: { horas: s2(f.horas) } });
        res.contratadas++;
      }
      // Horas entregadas: se suman por persona, proyecto y mes (la planilla puede repetir filas)
      const acum = new Map<string, number>();
      for (const f of b.entregadas) {
        const e = persona(f.recurso);
        const p = await proyecto(f);
        if (!e || !p || !f.horas) continue;
        const k = `${e.id}|${p}|${f.periodo}`;
        acum.set(k, (acum.get(k) ?? 0) + f.horas);
      }
      for (const [k, h] of acum) {
        const [e, p, per] = k.split('|');
        await this.guardarHoras(tx, e, p, per, h, null);
        res.horas++;
      }
      const capAcum = new Map<string, { horas: number; unidad: string | null }>();
      for (const f of b.capacidad) {
        const e = persona(f.recurso);
        if (!e || !f.horas) continue;
        const k = `${e.id}|${f.periodo}`;
        capAcum.set(k, { horas: (capAcum.get(k)?.horas ?? 0) + f.horas, unidad: capAcum.get(k)?.unidad ?? (await unidad(f.unidad)) });
      }
      for (const [k, v] of capAcum) {
        const [e, per] = k.split('|');
        await tx.delete(capacidad).where(and(eq(capacidad.empleadoId, e), eq(capacidad.periodo, per)));
        await tx.insert(capacidad).values({ empleadoId: e, periodo: per, horas: s2(v.horas), unidadNegocioId: v.unidad, tipo: 'total' });
        res.capacidad++;
      }
      return res;
    });
  }

  /** Tablero del mes: cobertura de cada contrato y ocupación de cada persona. */
  @Get('tablero')
  @RequierePermiso('proyectos:ver')
  async tablero(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ periodo }))) q: { periodo: string }) {
    const s = this.sociedad(u, soc, 'proyectos:ver');
    const db = this.dbs.db;
    const [ps, emps, uns] = await Promise.all([
      db.select({ p: proyectos, cliente: clientes.nombre }).from(proyectos).leftJoin(clientes, eq(clientes.id, proyectos.clienteId)).where(eq(proyectos.sociedadId, s)),
      db.select({ id: empleados.id, nombre: empleados.nombre, activo: empleados.activo }).from(empleados).where(eq(empleados.sociedadId, s)),
      db.select().from(unidadesNegocio),
    ]);
    const idsP = ps.map((x) => x.p.id);
    const idsE = emps.map((e) => e.id);
    const [hs, cont, caps] = await Promise.all([
      idsP.length ? db.select().from(horasImputadas).where(and(inArray(horasImputadas.proyectoId, idsP), eq(horasImputadas.periodo, q.periodo))) : [],
      idsP.length ? db.select().from(horasContratadas).where(and(inArray(horasContratadas.proyectoId, idsP), eq(horasContratadas.periodo, q.periodo))) : [],
      idsE.length ? db.select().from(capacidad).where(and(inArray(capacidad.empleadoId, idsE), eq(capacidad.periodo, q.periodo))) : [],
    ]);
    const tipoDe = new Map(ps.map((x) => [x.p.id, x.p.tipo]));
    const unidadDe = new Map(uns.map((x) => [x.id, x.nombre]));
    const porProyecto = ps
      .map((x) => {
        const c = cont.find((h) => h.proyectoId === x.p.id)?.horas ?? (x.p.tipo === 'cliente' ? x.p.horasMensuales : null);
        const e = hs.filter((h) => h.proyectoId === x.p.id).reduce((a, h) => a + Number(h.horas), 0);
        return { id: x.p.id, codigo: x.p.codigo, cliente: x.cliente, tipo: x.p.tipo, unidad: unidadDe.get(x.p.unidadNegocioId ?? '') ?? null, activo: x.p.activo, ...cobertura(c, e), personas: hs.filter((h) => h.proyectoId === x.p.id).map((h) => ({ empleadoId: h.empleadoId, horas: Number(h.horas) })) };
      })
      .filter((x) => x.activo || x.entregadas > 0)
      .sort((a, b) => (a.tipo === b.tipo ? a.codigo.localeCompare(b.codigo) : a.tipo === 'cliente' ? -1 : 1));
    const porPersona = emps
      .map((e) => {
        const cap = caps.filter((c) => c.empleadoId === e.id).reduce((a, c) => a + Number(c.horas), 0);
        const suyas = hs.filter((h) => h.empleadoId === e.id);
        return { id: e.id, nombre: e.nombre, ...ocupacion(cap, suyas.map((h) => ({ tipo: tipoDe.get(h.proyectoId) ?? 'cliente', horas: h.horas }))), proyectos: suyas.map((h) => ({ proyectoId: h.proyectoId, horas: Number(h.horas) })) };
      })
      .filter((p) => p.capacidad > 0 || p.entregadas > 0)
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
    const unidades = [...new Set(porProyecto.map((p) => p.unidad ?? 'Sin unidad'))].map((un) => {
      const delU = porProyecto.filter((p) => (p.unidad ?? 'Sin unidad') === un);
      const contr = delU.filter((p) => p.tipo === 'cliente').reduce((a, p) => a + p.contratadas, 0);
      const entr = delU.filter((p) => p.tipo === 'cliente').reduce((a, p) => a + p.entregadas, 0);
      return { unidad: un, contratadas: contr, aClientes: entr, id: delU.filter((p) => p.tipo === 'id').reduce((a, p) => a + p.entregadas, 0), estructura: delU.filter((p) => p.tipo === 'estructura').reduce((a, p) => a + p.entregadas, 0), cobertura: contr ? entr / contr : null };
    });
    return { periodo: q.periodo, proyectos: porProyecto, personas: porPersona, unidades };
  }

  /**
   * Margen real de los proyectos en un rango de meses: lo facturado del servicio vinculado
   * menos las horas de cada persona por su costo hora teórico (sueldo vigente del mes).
   * Requiere ver sueldos, porque el costo los revela.
   */
  @Get('margen')
  @RequierePermiso('proyectos:ver')
  async margen(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ desde: periodo, hasta: periodo }))) q: { desde: string; hasta: string }) {
    const s = this.sociedad(u, soc, 'proyectos:ver');
    if (!tienePermiso(u, 'rrhh:ver_sueldos', s)) throw new ForbiddenException('El margen real usa el costo de cada persona: hace falta el permiso para ver sueldos');
    const db = this.dbs.db;
    const ps = await db.select({ p: proyectos, cliente: clientes.nombre }).from(proyectos).leftJoin(clientes, eq(clientes.id, proyectos.clienteId)).where(and(eq(proyectos.sociedadId, s), eq(proyectos.tipo, 'cliente')));
    if (!ps.length) return [];
    const hs = await db.select().from(horasImputadas).where(and(inArray(horasImputadas.proyectoId, ps.map((x) => x.p.id)), gte(horasImputadas.periodo, q.desde), lte(horasImputadas.periodo, q.hasta)));
    const emps = [...new Set(hs.map((h) => h.empleadoId))];
    const sus = emps.length ? await db.select().from(sueldos).where(inArray(sueldos.empleadoId, emps)) : [];
    const costoHora = (empleadoId: string, per: string) => {
      const v = sueldoVigente(sus.filter((x) => x.empleadoId === empleadoId), per.slice(0, 8) + '28');
      return v ? costoHoraTeorico(v.bruto, PARAMETROS_POR_DEFECTO).toNumber() : null;
    };
    // Ingresos: facturas (en pesos) asignadas a cuotas del servicio vinculado, por período de la cuota
    const servs = ps.map((x) => x.p.servicioId).filter((x): x is string => !!x);
    const facts = servs.length
      ? await db
          .select({ servicioId: cuotas.servicioId, total: comprobantes.totalLocal, iva: comprobantes.iva, tc: comprobantes.tipoCambio, anulado: comprobantes.anulado })
          .from(cuotasComprobantes)
          .innerJoin(cuotas, eq(cuotas.id, cuotasComprobantes.cuotaId))
          .innerJoin(comprobantes, eq(comprobantes.id, cuotasComprobantes.comprobanteId))
          .where(and(inArray(cuotas.servicioId, servs), gte(cuotas.periodo, q.desde), lte(cuotas.periodo, q.hasta), sql`${comprobantes.anulado} = false`))
      : [];
    return ps.map((x) => {
      const ingresos = facts.filter((f) => f.servicioId === x.p.servicioId).reduce((a, f) => a + Number(f.total) - Number(f.iva) * Number(f.tc), 0);
      const delP = hs.filter((h) => h.proyectoId === x.p.id);
      return { id: x.p.id, codigo: x.p.codigo, cliente: x.cliente, servicioVinculado: !!x.p.servicioId, horas: delP.reduce((a, h) => a + Number(h.horas), 0), ...margenProyecto(ingresos, delP.map((h) => ({ horas: h.horas, costoHora: costoHora(h.empleadoId, h.periodo) }))) };
    });
  }
}
