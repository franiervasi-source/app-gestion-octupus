import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { cuilValido, diasDelPeriodo, diasEnPeriodo, saldoVacaciones, sueldoVigente, vigenciasDeSueldo } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService, type Tx } from '../../comun/db.service';
import { Ip, RequierePermiso, SociedadElegida, tienePermiso, Usuario, type UsuarioSesion } from '../../comun/decoradores';
import { ValidarZod } from '../../comun/zod.pipe';
import { cierresNovedades, empleados, licencias, novedades, sueldos } from '../../db/esquema';

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const periodo = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Período AAAA-MM');
const texto = z.string().trim().optional().nullable();
const esquemaEmpleado = z.object({
  nombre: z.string().trim().min(3),
  cuil: z.string().trim().optional().nullable().refine((c) => !c || cuilValido(c), 'El CUIL no es válido (revisá el dígito verificador)'),
  fechaIngreso: fecha,
  fechaEgreso: fecha.optional().nullable(),
  puesto: texto,
  area: texto,
  modalidad: z.enum(['dependencia', 'autonomo', 'exterior']).default('dependencia'),
  convenio: texto,
  categoria: texto,
  email: z.string().email().optional().nullable().or(z.literal('')),
  cbu: texto,
  obraSocial: texto,
  notas: texto,
  activo: z.boolean().default(true),
});
const esquemaSueldo = z.object({ vigenteDesde: fecha, bruto: z.coerce.number().positive(), motivo: texto });
const TIPOS_LICENCIA = ['vacaciones', 'enfermedad', 'estudio', 'maternidad', 'paternidad', 'matrimonio', 'fallecimiento', 'sin_goce', 'otra'] as const;
const esquemaLicencia = z
  .object({ empleadoId: z.string().uuid(), tipo: z.enum(TIPOS_LICENCIA), desde: fecha, hasta: fecha, anio: z.coerce.number().int().optional().nullable(), nota: texto })
  .refine((l) => l.hasta >= l.desde, { message: 'La licencia termina antes de empezar', path: ['hasta'] });
const esquemaNovedad = z.object({
  diasTrabajados: z.coerce.number().int().min(0).max(31).optional().nullable(),
  horasExtra50: z.coerce.number().min(0).default(0),
  horasExtra100: z.coerce.number().min(0).default(0),
  ausencias: z.coerce.number().int().min(0).max(31).default(0),
  adelantos: z.coerce.number().min(0).default(0),
  bonos: z.coerce.number().min(0).default(0),
  comisiones: z.coerce.number().min(0).default(0),
  observaciones: texto,
});
const esquemaImportar = z.object({
  filas: z.array(z.object({ nombre: z.string().trim().min(3), fechaIngreso: fecha, periodo, bruto: z.coerce.number().min(0).nullable() })).min(1).max(5000),
});
const finDe = (p: string) => {
  const d = new Date(`${p}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};

/** RRHH: legajos, sueldos (con permiso propio), licencias y novedades de liquidación. */
@ApiTags('Recursos humanos')
@Controller('rrhh')
export class RrhhController {
  constructor(private readonly dbs: DbService) {}

  private sociedad(u: UsuarioSesion, soc: string | undefined, permiso: string) {
    if (!soc) throw new BadRequestException('Elegí una sociedad arriba a la derecha: el personal es de cada sociedad');
    if (!tienePermiso(u, permiso, soc)) throw new ForbiddenException('No tenés permiso en esta sociedad');
    return soc;
  }

  private async empleado(u: UsuarioSesion, id: string, permiso: string) {
    const [e] = await this.dbs.db.select().from(empleados).where(eq(empleados.id, id));
    if (!e) throw new NotFoundException('Empleado inexistente');
    this.sociedad(u, e.sociedadId, permiso);
    return e;
  }

  private puedeSueldos = (u: UsuarioSesion, soc: string) => tienePermiso(u, 'rrhh:ver_sueldos', soc);

  // ── Legajos ──
  /** Sin el permiso rrhh:ver_sueldos la respuesta no trae ningún importe. */
  @Get('empleados')
  @RequierePermiso('rrhh:ver')
  async listar(@Usuario() u: UsuarioSesion, @SociedadElegida() soc?: string) {
    const s = this.sociedad(u, soc, 'rrhh:ver');
    const es = await this.dbs.db.select().from(empleados).where(eq(empleados.sociedadId, s)).orderBy(asc(empleados.nombre));
    if (!this.puedeSueldos(u, s) || !es.length) return es.map((e) => ({ ...e, sueldoVigente: undefined }));
    const ss = await this.dbs.db.select().from(sueldos).where(inArray(sueldos.empleadoId, es.map((e) => e.id)));
    const hoy = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    return es.map((e) => ({ ...e, sueldoVigente: sueldoVigente(ss.filter((x) => x.empleadoId === e.id), hoy)?.bruto ?? null }));
  }

  @Post('empleados')
  @RequierePermiso('rrhh:editar')
  async crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaEmpleado)) b: z.infer<typeof esquemaEmpleado>) {
    const s = this.sociedad(u, soc, 'rrhh:editar');
    const [e] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(empleados).values({ ...b, sociedadId: s, email: b.email || null }).returning());
    return e;
  }

  @Patch('empleados/:id')
  @RequierePermiso('rrhh:editar')
  async editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaEmpleado.partial())) b: Partial<z.infer<typeof esquemaEmpleado>>) {
    await this.empleado(u, id, 'rrhh:editar');
    const [e] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(empleados).set({ ...b, ...(b.email !== undefined ? { email: b.email || null } : {}) }).where(eq(empleados.id, id)).returning());
    return e;
  }

  @Get('empleados/:id/sueldos')
  @RequierePermiso('rrhh:ver_sueldos')
  async historial(@Usuario() u: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    await this.empleado(u, id, 'rrhh:ver_sueldos');
    return this.dbs.db.select().from(sueldos).where(eq(sueldos.empleadoId, id)).orderBy(asc(sueldos.vigenteDesde));
  }

  @Post('empleados/:id/sueldos')
  @RequierePermiso('rrhh:ver_sueldos')
  async nuevoSueldo(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaSueldo)) b: z.infer<typeof esquemaSueldo>) {
    const e = await this.empleado(u, id, 'rrhh:ver_sueldos');
    if (!tienePermiso(u, 'rrhh:editar', e.sociedadId)) throw new ForbiddenException('Hace falta además el permiso para editar RRHH');
    const bruto = new Decimal(b.bruto).toFixed(2);
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) =>
      tx.insert(sueldos).values({ empleadoId: id, vigenteDesde: b.vigenteDesde, bruto, motivo: b.motivo ?? null }).onConflictDoUpdate({ target: [sueldos.empleadoId, sueldos.vigenteDesde], set: { bruto, motivo: b.motivo ?? null } }).returning(),
    );
    return r;
  }

  /**
   * Importa el Excel de payroll: crea los legajos que falten (por nombre) y arma el historial de sueldos
   * con un cambio cada vez que el bruto del mes es distinto al anterior. Los importes requieren rrhh:ver_sueldos.
   */
  @Post('importar')
  @RequierePermiso('rrhh:editar')
  importar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Body(new ValidarZod(esquemaImportar)) b: z.infer<typeof esquemaImportar>) {
    const s = this.sociedad(u, soc, 'rrhh:editar');
    const conSueldos = b.filas.some((f) => f.bruto);
    if (conSueldos && !this.puedeSueldos(u, s)) throw new ForbiddenException('El archivo trae sueldos: hace falta el permiso para ver sueldos');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => this.importarFilas(tx, s, b.filas));
  }

  private async importarFilas(tx: Tx, sociedadId: string, filas: z.infer<typeof esquemaImportar>['filas']) {
    const ultimo = filas.map((f) => f.periodo).sort().at(-1)!;
    // Quien figura en meses anteriores pero no en el último: probablemente se fue (la fecha de egreso la carga una persona)
    const res = { empleadosNuevos: 0, sueldosCargados: 0, empleados: 0, ultimoPeriodo: ultimo, ausentesUltimoMes: [] as string[] };
    const norm = (n: string) => n.replace(/\s+/g, ' ').trim();
    const porNombre = new Map<string, typeof filas>();
    for (const f of filas) porNombre.set(norm(f.nombre).toLowerCase(), [...(porNombre.get(norm(f.nombre).toLowerCase()) ?? []), f]);
    const existentes = await tx.select().from(empleados).where(eq(empleados.sociedadId, sociedadId));
    for (const [clave, fs] of porNombre) {
      res.empleados++;
      if (!fs.some((f) => f.periodo === ultimo)) res.ausentesUltimoMes.push(norm(fs[0].nombre));
      let e = existentes.find((x) => norm(x.nombre).toLowerCase() === clave);
      if (!e) {
        [e] = await tx.insert(empleados).values({ sociedadId, nombre: norm(fs[0].nombre), fechaIngreso: fs[0].fechaIngreso }).returning();
        res.empleadosNuevos++;
      }
      const actuales = await tx.select().from(sueldos).where(eq(sueldos.empleadoId, e.id));
      for (const v of vigenciasDeSueldo(fs.filter((f) => f.bruto !== null).map((f) => ({ periodo: f.periodo, bruto: f.bruto! })))) {
        const anterior = sueldoVigente(actuales, v.vigenteDesde);
        if (anterior && new Decimal(anterior.bruto).eq(v.bruto)) continue;
        await tx.insert(sueldos).values({ empleadoId: e.id, vigenteDesde: v.vigenteDesde, bruto: v.bruto, motivo: 'Importado del payroll' }).onConflictDoUpdate({ target: [sueldos.empleadoId, sueldos.vigenteDesde], set: { bruto: v.bruto } });
        actuales.push({ ...actuales[0], vigenteDesde: v.vigenteDesde, bruto: v.bruto });
        res.sueldosCargados++;
      }
    }
    return res;
  }

  // ── Licencias ──
  @Get('licencias')
  @RequierePermiso('rrhh:ver')
  async listarLicencias(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ desde: fecha.optional(), hasta: fecha.optional() }))) q: { desde?: string; hasta?: string }) {
    const s = this.sociedad(u, soc, 'rrhh:ver');
    return this.dbs.db
      .select({ l: licencias, empleado: empleados.nombre })
      .from(licencias)
      .innerJoin(empleados, eq(empleados.id, licencias.empleadoId))
      .where(and(eq(empleados.sociedadId, s), q.desde ? gte(licencias.hasta, q.desde) : undefined, q.hasta ? lte(licencias.desde, q.hasta) : undefined))
      .orderBy(sql`${licencias.desde} desc`)
      .then((r) => r.map((x) => ({ ...x.l, empleado: x.empleado })));
  }

  @Post('licencias')
  @RequierePermiso('rrhh:editar')
  async crearLicencia(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaLicencia)) b: z.infer<typeof esquemaLicencia>) {
    const e = await this.empleado(u, b.empleadoId, 'rrhh:editar');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      const solapa = await tx.select().from(licencias).where(and(eq(licencias.empleadoId, e.id), lte(licencias.desde, b.hasta), gte(licencias.hasta, b.desde), sql`${licencias.estado} <> 'rechazada'`));
      if (solapa.length) throw new BadRequestException('Ya hay una licencia de esta persona que se superpone con esas fechas');
      const [l] = await tx.insert(licencias).values({ ...b, anio: b.tipo === 'vacaciones' ? (b.anio ?? Number(b.desde.slice(0, 4))) : null }).returning();
      return l;
    });
  }

  @Post('licencias/:id/:decision')
  @RequierePermiso('rrhh:aprobar')
  async decidir(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Param('decision') decision: string) {
    if (decision !== 'aprobar' && decision !== 'rechazar') throw new NotFoundException('Acción desconocida');
    const [l] = await this.dbs.db.select().from(licencias).where(eq(licencias.id, id));
    if (!l) throw new NotFoundException('Licencia inexistente');
    await this.empleado(u, l.empleadoId, 'rrhh:aprobar');
    if (l.estado !== 'solicitada') throw new BadRequestException(`La licencia ya está ${l.estado}`);
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(licencias).set({ estado: decision === 'aprobar' ? 'aprobada' : 'rechazada' }).where(eq(licencias.id, id)).returning());
    return r;
  }

  /** Días de vacaciones que corresponden, tomados y saldo de cada persona en un año. */
  @Get('vacaciones')
  @RequierePermiso('rrhh:ver')
  async vacaciones(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Query(new ValidarZod(z.object({ anio: z.coerce.number().int().min(2000).max(2100) }))) q: { anio: number }) {
    const s = this.sociedad(u, soc, 'rrhh:ver');
    const es = (await this.dbs.db.select().from(empleados).where(eq(empleados.sociedadId, s)).orderBy(asc(empleados.nombre))).filter((e) => e.activo && e.modalidad === 'dependencia');
    const ls = es.length ? await this.dbs.db.select().from(licencias).where(inArray(licencias.empleadoId, es.map((e) => e.id))) : [];
    return es.map((e) => ({ empleadoId: e.id, empleado: e.nombre, fechaIngreso: e.fechaIngreso, ...saldoVacaciones(e.fechaIngreso, q.anio, ls.filter((l) => l.empleadoId === e.id)) }));
  }

  // ── Novedades ──
  @Get('novedades/:periodo')
  @RequierePermiso('rrhh:ver')
  async novedadesDelPeriodo(@Usuario() u: UsuarioSesion, @SociedadElegida() soc: string | undefined, @Param('periodo') p: string) {
    const s = this.sociedad(u, soc, 'rrhh:ver');
    if (!periodo.safeParse(p).success) throw new BadRequestException('Período AAAA-MM');
    const ini = `${p}-01`;
    const fin = finDe(p);
    const es = (await this.dbs.db.select().from(empleados).where(eq(empleados.sociedadId, s)).orderBy(asc(empleados.nombre))).filter((e) => e.fechaIngreso <= fin && (!e.fechaEgreso || e.fechaEgreso >= ini));
    const ids = es.map((e) => e.id);
    const [ns, ls, ss, cierre] = await Promise.all([
      ids.length ? this.dbs.db.select().from(novedades).where(and(inArray(novedades.empleadoId, ids), eq(novedades.periodo, p))) : [],
      ids.length ? this.dbs.db.select().from(licencias).where(and(inArray(licencias.empleadoId, ids), lte(licencias.desde, fin), gte(licencias.hasta, ini))) : [],
      ids.length && this.puedeSueldos(u, s) ? this.dbs.db.select().from(sueldos).where(inArray(sueldos.empleadoId, ids)) : [],
      this.dbs.db.select().from(cierresNovedades).where(and(eq(cierresNovedades.sociedadId, s), eq(cierresNovedades.periodo, p))),
    ]);
    const conSueldos = this.puedeSueldos(u, s);
    return {
      periodo: p,
      diasDelPeriodo: diasDelPeriodo(p),
      cerrado: cierre.length > 0,
      verSueldos: conSueldos,
      filas: es.map((e) => {
        const n = ns.find((x) => x.empleadoId === e.id) ?? null;
        const lics = ls.filter((l) => l.empleadoId === e.id && l.estado === 'aprobada').map((l) => ({ tipo: l.tipo, desde: l.desde, hasta: l.hasta, dias: diasEnPeriodo(l, p) }));
        const hist = ss.filter((x) => x.empleadoId === e.id);
        const vig = conSueldos ? sueldoVigente(hist, fin) : null;
        const cambio = conSueldos ? hist.find((x) => x.vigenteDesde >= ini && x.vigenteDesde <= fin) : null;
        return {
          empleadoId: e.id,
          empleado: e.nombre,
          cuil: e.cuil,
          modalidad: e.modalidad,
          alta: e.fechaIngreso >= ini ? e.fechaIngreso : null,
          baja: e.fechaEgreso && e.fechaEgreso <= fin ? e.fechaEgreso : null,
          licencias: lics,
          ...(conSueldos ? { sueldoBasico: vig?.bruto ?? null, cambioSueldo: cambio ? { desde: cambio.vigenteDesde, bruto: cambio.bruto } : null } : {}),
          novedad: n,
        };
      }),
    };
  }

  @Put('novedades/:periodo/:empleadoId')
  @RequierePermiso('rrhh:editar')
  async guardarNovedad(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('periodo') p: string, @Param('empleadoId', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaNovedad)) b: z.infer<typeof esquemaNovedad>) {
    if (!periodo.safeParse(p).success) throw new BadRequestException('Período AAAA-MM');
    const e = await this.empleado(u, id, 'rrhh:editar');
    const [cerrado] = await this.dbs.db.select().from(cierresNovedades).where(and(eq(cierresNovedades.sociedadId, e.sociedadId), eq(cierresNovedades.periodo, p)));
    if (cerrado) throw new BadRequestException('Las novedades de este mes ya se cerraron y se enviaron al estudio contable');
    const valores = { ...b, horasExtra50: String(b.horasExtra50), horasExtra100: String(b.horasExtra100), adelantos: new Decimal(b.adelantos).toFixed(2), bonos: new Decimal(b.bonos).toFixed(2), comisiones: new Decimal(b.comisiones).toFixed(2) };
    const [r] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(novedades).values({ ...valores, empleadoId: id, periodo: p }).onConflictDoUpdate({ target: [novedades.empleadoId, novedades.periodo], set: valores }).returning());
    return r;
  }

  @Post('novedades/:periodo/:accion')
  @RequierePermiso('rrhh:aprobar')
  cerrar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @SociedadElegida() soc: string | undefined, @Param('periodo') p: string, @Param('accion') accion: string) {
    const s = this.sociedad(u, soc, 'rrhh:aprobar');
    if (!periodo.safeParse(p).success) throw new BadRequestException('Período AAAA-MM');
    if (accion !== 'cerrar' && accion !== 'reabrir') throw new NotFoundException('Acción desconocida');
    return this.dbs.transaccion({ usuarioId: u.id, ip }, async (tx) => {
      if (accion === 'cerrar') await tx.insert(cierresNovedades).values({ sociedadId: s, periodo: p }).onConflictDoNothing();
      else await tx.delete(cierresNovedades).where(and(eq(cierresNovedades.sociedadId, s), eq(cierresNovedades.periodo, p)));
      return { periodo: p, cerrado: accion === 'cerrar' };
    });
  }
}
