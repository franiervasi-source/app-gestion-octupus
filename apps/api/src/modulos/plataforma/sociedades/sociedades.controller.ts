import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { participacionEfectiva } from '@octupus/dominio';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { accionistas, monedas, participaciones, sociedades } from '../../../db/esquema';
import { DbService } from '../../../comun/db.service';
import { Ip, RequierePermiso, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';

const esquemaSociedad = z.object({
  codigo: z.string().min(2).max(20),
  razonSocial: z.string().min(2),
  nombreCorto: z.string().min(2),
  pais: z.string().length(2).transform((p) => p.toUpperCase()),
  identificacionFiscal: z.string().optional().nullable(),
  domicilio: z.string().trim().optional().nullable(),
  ingresosBrutos: z.string().trim().optional().nullable(),
  monedaFuncional: z.string().length(3),
  activa: z.boolean().default(true),
});
const esquemaAccionista = z.object({ nombre: z.string().min(2), activo: z.boolean().default(true) });
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD');
const esquemaParticipacion = z
  .object({
    accionistaId: z.string().uuid().nullable().default(null),
    sociedadDuenaId: z.string().uuid().nullable().default(null),
    sociedadPoseidaId: z.string().uuid(),
    porcentaje: z.coerce.number().gt(0).lte(1),
    vigenteDesde: fecha,
    vigenteHasta: fecha.nullable().default(null),
  })
  .refine((p) => !!p.accionistaId !== !!p.sociedadDuenaId, 'La dueña es un accionista o una sociedad, no ambos');

@ApiTags('Sociedades y accionistas')
@Controller()
export class SociedadesController {
  constructor(private readonly dbs: DbService) {}

  /** Las sociedades activas las ve cualquier usuario con sesión: el selector de sociedad las necesita. */
  @Get('sociedades')
  listar() {
    return this.dbs.db.select().from(sociedades).orderBy(asc(sociedades.codigo));
  }

  @Get('monedas')
  monedas() {
    return this.dbs.db.select().from(monedas).orderBy(asc(monedas.codigo));
  }

  @Post('sociedades')
  @RequierePermiso('plataforma:sociedades_editar')
  async crear(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaSociedad)) b: z.infer<typeof esquemaSociedad>) {
    const [s] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(sociedades).values(b).returning());
    return s;
  }

  @Patch('sociedades/:id')
  @RequierePermiso('plataforma:sociedades_editar')
  async editar(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaSociedad.partial())) b: Partial<z.infer<typeof esquemaSociedad>>) {
    const [s] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(sociedades).set(b).where(eq(sociedades.id, id)).returning());
    if (!s) throw new NotFoundException('Sociedad inexistente');
    return s;
  }

  @Get('accionistas')
  @RequierePermiso('plataforma:sociedades_ver')
  accionistas() {
    return this.dbs.db.select().from(accionistas).orderBy(asc(accionistas.nombre));
  }

  @Post('accionistas')
  @RequierePermiso('plataforma:sociedades_editar')
  async crearAccionista(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaAccionista)) b: z.infer<typeof esquemaAccionista>) {
    const [a] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(accionistas).values(b).returning());
    return a;
  }

  @Get('participaciones')
  @RequierePermiso('plataforma:sociedades_ver')
  participaciones() {
    return this.dbs.db.select().from(participaciones);
  }

  @Post('participaciones')
  @RequierePermiso('plataforma:sociedades_editar')
  async crearParticipacion(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaParticipacion)) b: z.infer<typeof esquemaParticipacion>) {
    const [p] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(participaciones).values({ ...b, porcentaje: String(b.porcentaje) }).returning());
    return p;
  }

  /** Participación efectiva de cada accionista en cada sociedad, siguiendo la cascada (vigente hoy). */
  @Get('participaciones/efectivas')
  @RequierePermiso('plataforma:sociedades_ver')
  async efectivas() {
    const hoy = new Date().toISOString().slice(0, 10);
    const ps = (await this.dbs.db.select().from(participaciones)).filter((p) => p.vigenteDesde <= hoy && (!p.vigenteHasta || p.vigenteHasta >= hoy));
    const grafo = ps.map((p) => ({ duena: (p.accionistaId ?? p.sociedadDuenaId)!, poseida: p.sociedadPoseidaId, porcentaje: p.porcentaje }));
    const [acc, socs] = await Promise.all([this.dbs.db.select().from(accionistas), this.dbs.db.select().from(sociedades)]);
    return acc.flatMap((a) =>
      socs.map((s) => ({ accionistaId: a.id, accionista: a.nombre, sociedadId: s.id, sociedad: s.nombreCorto, porcentaje: participacionEfectiva(grafo, a.id, s.id).toNumber() })).filter((x) => x.porcentaje > 0),
    );
  }
}
