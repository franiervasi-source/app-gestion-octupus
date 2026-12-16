import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DbService } from '../../../comun/db.service';
import { Ip, Usuario, type UsuarioSesion } from '../../../comun/decoradores';
import { ValidarZod } from '../../../comun/zod.pipe';
import { auditoria, pendientes, usoAplicaciones } from '../../../db/esquema';

/** Lo que el usuario hizo, en palabras: qué registro y a dónde ir para verlo. */
const QUE: Record<string, { nombre: string; plural: string; ruta: string; dato: string[]; una?: true }> = {
  comprobantes: { nombre: 'comprobante de venta', plural: 'comprobantes de venta', ruta: '/ventas/comprobantes', dato: ['numero'] },
  cobros: { nombre: 'cobro', plural: 'cobros', ruta: '/ventas/cobros', dato: ['numero'] },
  clientes: { nombre: 'cliente', plural: 'clientes', ruta: '/ventas/clientes', dato: ['nombre'] },
  facturas_compra: { nombre: 'factura de compra', plural: 'facturas de compra', una: true, ruta: '/compras', dato: ['numero'] },
  pagos: { nombre: 'orden de pago', plural: 'órdenes de pago', una: true, ruta: '/compras/pagos', dato: ['numero'] },
  proveedores: { nombre: 'proveedor', plural: 'proveedores', ruta: '/compras/proveedores', dato: ['nombre'] },
  asientos: { nombre: 'asiento', plural: 'asientos', ruta: '/contabilidad', dato: ['numero', 'descripcion'] },
  cuentas: { nombre: 'cuenta contable', plural: 'cuentas contables', una: true, ruta: '/contabilidad/plan', dato: ['codigo', 'nombre'] },
  movimientos_tesoreria: { nombre: 'movimiento de caja', plural: 'movimientos de caja', ruta: '/caja', dato: ['descripcion'] },
  cuentas_tesoreria: { nombre: 'cuenta de caja o banco', plural: 'cuentas de caja o banco', una: true, ruta: '/caja/cuentas', dato: ['nombre'] },
  cheques: { nombre: 'cheque', plural: 'cheques', ruta: '/caja/cheques', dato: ['numero'] },
  cuotas: { nombre: 'cuota del plan de facturación', plural: 'cuotas del plan de facturación', una: true, ruta: '/ventas', dato: ['periodo'] },
  contratos: { nombre: 'orden de compra', plural: 'órdenes de compra', una: true, ruta: '/m/contratos', dato: ['numero', 'nombre'] },
  oportunidades: { nombre: 'oportunidad', plural: 'oportunidades', una: true, ruta: '/comercial', dato: ['nombre'] },
  proyectos: { nombre: 'proyecto', plural: 'proyectos', ruta: '/proyectos', dato: ['nombre'] },
  empleados: { nombre: 'legajo', plural: 'legajos', ruta: '/rrhh', dato: ['nombre', 'apellido'] },
  usuarios: { nombre: 'usuario', plural: 'usuarios', ruta: '/admin/usuarios', dato: ['nombre'] },
  cotizaciones: { nombre: 'tipo de cambio', plural: 'tipos de cambio', ruta: '/admin/tipo-cambio', dato: ['fecha'] },
};
const VERBO: Record<string, string> = { INSERT: 'Creaste', UPDATE: 'Modificaste', DELETE: 'Borraste' };

const esquemaPendiente = z.object({
  texto: z.string().trim().min(2, 'Escribí qué tenés que hacer').max(300),
  prioridad: z.enum(['alta', 'media', 'baja']).default('media'),
  vence: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

/** El inicio de cada usuario: sus pantallas más usadas, lo último que hizo y sus pendientes. */
@ApiTags('Inicio')
@Controller('inicio')
export class InicioController {
  constructor(private readonly dbs: DbService) {}

  @Get('uso')
  uso(@Usuario() u: UsuarioSesion) {
    return this.dbs.db.select({ aplicacion: usoAplicaciones.aplicacion, visitas: usoAplicaciones.visitas, ultimaVez: usoAplicaciones.ultimaVez }).from(usoAplicaciones).where(eq(usoAplicaciones.usuarioId, u.id)).orderBy(desc(usoAplicaciones.visitas));
  }

  @Post('uso')
  async sumarUso(@Usuario() u: UsuarioSesion, @Body(new ValidarZod(z.object({ aplicacion: z.string().regex(/^[a-z0-9-]{1,40}$/) }))) b: { aplicacion: string }) {
    await this.dbs.db
      .insert(usoAplicaciones)
      .values({ usuarioId: u.id, aplicacion: b.aplicacion, visitas: 1 })
      .onConflictDoUpdate({ target: [usoAplicaciones.usuarioId, usoAplicaciones.aplicacion], set: { visitas: sql`${usoAplicaciones.visitas} + 1`, ultimaVez: sql`now()` } });
    return { ok: true };
  }

  /** Lo último que hizo el usuario (de la auditoría), sin el detalle interno como líneas o aplicaciones. */
  @Get('actividad')
  async actividad(@Usuario() u: UsuarioSesion) {
    const fs = await this.dbs.db
      .select()
      .from(auditoria)
      .where(and(eq(auditoria.usuarioId, u.id), isNotNull(auditoria.usuarioId), inArray(auditoria.tabla, Object.keys(QUE))))
      .orderBy(desc(auditoria.id))
      .limit(500);
    const vistos = new Set<string>();
    const res: { fecha: Date; texto: string; detalle: string; ruta: string; clave: string; n: number }[] = [];
    for (const f of fs) {
      const r = (f.despues ?? f.antes ?? {}) as Record<string, unknown>;
      // Lo copiado de APPLYSYS no es algo que la persona cargó: no aparece
      if (r.historico === true || r.origen === 'applysys') continue;
      const clave = `${f.tabla}:${f.registroId}`;
      if (vistos.has(clave)) continue; // una línea por registro: la última acción
      vistos.add(clave);
      const q = QUE[f.tabla];
      const verbo = f.accion === 'UPDATE' && r.anulado === true && (f.antes as Record<string, unknown> | null)?.anulado === false ? 'Anulaste' : VERBO[f.accion] ?? f.accion;
      // Muchos cambios iguales en el mismo minuto (una importación) van en una sola línea
      const grupo = `${verbo}|${f.tabla}|${f.fecha.toISOString().slice(0, 16)}`;
      const previo = res.at(-1);
      if (previo && previo.clave === grupo) {
        previo.n++;
        previo.texto = `${verbo} ${previo.n} ${q.plural}`;
        previo.detalle = '';
        continue;
      }
      if (res.length >= 8) break;
      const dato = q.dato.map((k) => r[k]).filter((x) => x !== null && x !== undefined && x !== '').join(' · ');
      res.push({ fecha: f.fecha, texto: `${verbo} ${q.una ? 'una' : 'un'} ${q.nombre}`, detalle: String(dato).slice(0, 80), ruta: q.ruta, clave: grupo, n: 1 });
    }
    return res.map(({ clave: _c, n: _n, ...x }) => x);
  }

  @Get('pendientes')
  listarPendientes(@Usuario() u: UsuarioSesion) {
    return this.dbs.db
      .select()
      .from(pendientes)
      .where(eq(pendientes.usuarioId, u.id))
      .orderBy(pendientes.hecho, sql`case ${pendientes.prioridad} when 'alta' then 0 when 'media' then 1 else 2 end`, sql`${pendientes.vence} nulls last`, desc(pendientes.creadoEl));
  }

  @Post('pendientes')
  async crearPendiente(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Body(new ValidarZod(esquemaPendiente)) b: z.infer<typeof esquemaPendiente>) {
    const [p] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.insert(pendientes).values({ ...b, usuarioId: u.id }).returning());
    return p;
  }

  @Patch('pendientes/:id')
  async editarPendiente(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string, @Body(new ValidarZod(esquemaPendiente.partial().extend({ hecho: z.boolean().optional() }))) b: Partial<z.infer<typeof esquemaPendiente>> & { hecho?: boolean }) {
    await this.mio(u, id);
    if (!Object.keys(b).length) throw new BadRequestException('No hay cambios');
    const hecho = b.hecho === undefined ? {} : { hechoEl: b.hecho ? new Date() : null };
    const [p] = await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.update(pendientes).set({ ...b, ...hecho }).where(eq(pendientes.id, id)).returning());
    return p;
  }

  @Delete('pendientes/:id')
  async borrarPendiente(@Usuario() u: UsuarioSesion, @Ip() ip: string, @Param('id', ParseUUIDPipe) id: string) {
    await this.mio(u, id);
    await this.dbs.transaccion({ usuarioId: u.id, ip }, (tx) => tx.delete(pendientes).where(eq(pendientes.id, id)));
    return { ok: true };
  }

  /** Cada pendiente es de quien lo anotó: nadie más lo ve ni lo toca. */
  private async mio(u: UsuarioSesion, id: string) {
    const [p] = await this.dbs.db.select().from(pendientes).where(eq(pendientes.id, id));
    if (!p || p.usuarioId !== u.id) throw new NotFoundException('Pendiente inexistente');
    return p;
  }
}
