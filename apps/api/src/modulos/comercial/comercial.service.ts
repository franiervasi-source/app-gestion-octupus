import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { costoHoraPerfil, eerrDelDeal, type Etapa, forecastMensual, type LineaPropuesta, probabilidadDe, type TipoLinea, valorTotal } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { clientes, cuotas, oportunidades, perfilesCosto, propuestas, propuestasLineas, servicios, sociedades, unidadesNegocio } from '../../db/esquema';

const hoy = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
type Db = Tx;

/** Pipeline, propuestas con su EERR y pase de un deal ganado al plan de facturación. */
@Injectable()
export class ComercialService {
  constructor(private readonly dbs: DbService) {}

  get db() {
    return this.dbs.db as unknown as Db;
  }

  /** Perfiles vigentes a una fecha: por nombre, el de vigencia más reciente. */
  async perfilesVigentes(db: Db, fecha = hoy()) {
    const todos = await db.select().from(perfilesCosto).where(and(eq(perfilesCosto.activo, true), lte(perfilesCosto.vigenteDesde, fecha))).orderBy(asc(perfilesCosto.nombre), desc(perfilesCosto.vigenteDesde));
    const vistos = new Set<string>();
    return todos.filter((p) => {
      const k = p.nombre.toLowerCase();
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
  }

  /** Calcula una propuesta: costo hora de cada perfil en la moneda de la propuesta, precio, margen y EERR. */
  async calcular(db: Db, propuestaId: string, tasaImpuestos = 0) {
    const [p] = await db.select().from(propuestas).where(eq(propuestas.id, propuestaId));
    if (!p) throw new NotFoundException('Propuesta inexistente');
    const ls = await db.select().from(propuestasLineas).where(eq(propuestasLineas.propuestaId, propuestaId)).orderBy(asc(propuestasLineas.orden));
    const perfiles = ls.some((l) => l.perfilId) ? await db.select().from(perfilesCosto).where(inArray(perfilesCosto.id, ls.filter((l) => l.perfilId).map((l) => l.perfilId!))) : [];
    const lineas: (LineaPropuesta & { id: string; perfilId: string | null })[] = ls.map((l) => {
      const perfil = perfiles.find((x) => x.id === l.perfilId);
      // Si la moneda del perfil y la de la propuesta coinciden, no se convierte
      const tc = perfil && perfil.moneda !== p.moneda ? p.tipoCambio : 1;
      return {
        id: l.id,
        perfilId: l.perfilId,
        tipo: l.tipo as TipoLinea,
        descripcion: l.descripcion,
        cantidad: l.cantidad,
        horas: l.horas,
        costoUnitario: perfil ? costoHoraPerfil(perfil, tc).toDecimalPlaces(4).toString() : l.costoUnitario,
        precioUnitario: l.precioUnitario,
      };
    });
    const e = eerrDelDeal(lineas, { margenObjetivo: p.margenObjetivo, tasaImpuestos });
    const f = (d: Decimal) => d.toFixed(2);
    return {
      propuesta: p,
      lineas: lineas.map((l, i) => ({ ...l, costoUnitario: l.costoUnitario === null ? null : new Decimal(l.costoUnitario).toFixed(4), costo: f(e.lineas[i].costo), precio: f(e.lineas[i].precio), margen: f(e.lineas[i].margen), margenPorcentaje: e.lineas[i].margenPorcentaje?.toNumber() ?? null })),
      eerr: {
        ventas: f(e.ventas),
        ventasPorTipo: Object.fromEntries(Object.entries(e.ventasPorTipo).map(([k, v]) => [k, f(v)])),
        costoDirecto: f(e.costoDirecto),
        costoPorTipo: Object.fromEntries(Object.entries(e.costoPorTipo).map(([k, v]) => [k, f(v)])),
        impuestos: f(e.impuestos),
        costoTotal: f(e.costoTotal),
        contribucionMarginal: f(e.contribucionMarginal),
        margenPorcentaje: e.margenPorcentaje?.toNumber() ?? null,
        comisionVenta: f(e.comisionVenta),
        resultado: f(e.resultado),
      },
    };
  }

  async listar(sociedadId: string | undefined) {
    const ops = await this.dbs.db.select().from(oportunidades).where(sociedadId ? eq(oportunidades.sociedadId, sociedadId) : undefined).orderBy(desc(oportunidades.modificadoEl));
    const [cls, uns] = await Promise.all([this.dbs.db.select({ id: clientes.id, nombre: clientes.nombre }).from(clientes), this.dbs.db.select().from(unidadesNegocio)]);
    const props = ops.length ? await this.dbs.db.select({ id: propuestas.id, oportunidadId: propuestas.oportunidadId, version: propuestas.version, estado: propuestas.estado }).from(propuestas).where(inArray(propuestas.oportunidadId, ops.map((o) => o.id))) : [];
    return ops.map((o) => ({
      ...o,
      cliente: cls.find((c) => c.id === o.clienteId)?.nombre ?? o.prospecto ?? '',
      unidadNegocio: uns.find((u) => u.id === o.unidadNegocioId)?.nombre ?? null,
      probabilidadEfectiva: probabilidadDe({ etapa: o.etapa as Etapa, probabilidad: o.probabilidad }).toNumber(),
      valorTotal: valorTotal(o).toFixed(2),
      propuestas: props.filter((p) => p.oportunidadId === o.id).sort((a, b) => b.version - a.version),
    }));
  }

  /** Totales por etapa (valor total y ponderado) en cada moneda. */
  async pipeline(sociedadId: string | undefined) {
    const ops = await this.listar(sociedadId);
    const r: Record<string, Record<string, { cantidad: number; total: number; ponderado: number }>> = {};
    for (const o of ops) {
      const x = ((r[o.etapa] ??= {})[o.moneda] ??= { cantidad: 0, total: 0, ponderado: 0 });
      x.cantidad++;
      x.total += Number(o.valorTotal);
      x.ponderado += Number(o.valorTotal) * o.probabilidadEfectiva;
    }
    return r;
  }

  async forecast(sociedadId: string | undefined) {
    const ops = await this.listar(sociedadId);
    const porMoneda = new Map<string, typeof ops>();
    for (const o of ops) porMoneda.set(o.moneda, [...(porMoneda.get(o.moneda) ?? []), o]);
    return [...porMoneda.entries()].map(([moneda, os]) => ({
      moneda,
      meses: [...forecastMensual(os.map((o) => ({ ...o, etapa: o.etapa as Etapa }))).entries()].map(([mes, v]) => ({ mes, total: v.total.toFixed(2), ponderado: v.ponderado.toFixed(2) })),
    }));
  }

  /**
   * Deal ganado: crea el cliente si era un prospecto y carga en el plan de facturación
   * un servicio con una cuota por mes (monto mensual), desde el inicio estimado.
   */
  async pasarAFacturacion(tx: Tx, oportunidadId: string, ivaPorcentaje: number) {
    const [o] = await tx.select().from(oportunidades).where(eq(oportunidades.id, oportunidadId));
    if (!o) throw new NotFoundException('Oportunidad inexistente');
    if (o.etapa !== 'ganada') throw new BadRequestException('Solo se pasan a facturación las oportunidades ganadas');
    const mensual = o.montoMensual && Number(o.montoMensual) > 0 && o.meses;
    const unico = o.montoUnico && Number(o.montoUnico) > 0;
    if (!mensual && !unico) throw new BadRequestException('Falta el monto mensual con sus meses o el monto único');
    if (!o.inicioEstimado) throw new BadRequestException('Falta el inicio estimado');
    let clienteId = o.clienteId;
    let clienteNuevo = false;
    if (!clienteId) {
      const nombre = (o.prospecto ?? '').trim();
      if (!nombre) throw new BadRequestException('La oportunidad no tiene cliente ni prospecto');
      const [ya] = await tx.select().from(clientes).where(and(eq(clientes.sociedadId, o.sociedadId), sql`lower(${clientes.nombre}) = lower(${nombre})`));
      if (ya) clienteId = ya.id;
      else {
        [{ id: clienteId }] = await tx.insert(clientes).values({ sociedadId: o.sociedadId, nombre, monedaFacturacion: o.moneda }).returning({ id: clientes.id });
        clienteNuevo = true;
      }
      await tx.update(oportunidades).set({ clienteId }).where(eq(oportunidades.id, o.id));
    }
    const cid = clienteId;
    const inicio = o.inicioEstimado;
    let creadas = 0;
    /** Busca o crea el servicio y carga una cuota por período (si ya estaba, no la duplica). */
    const cargar = async (descripcion: string, monto: Decimal, meses: number) => {
      let [sv] = await tx.select().from(servicios).where(and(eq(servicios.clienteId, cid), sql`lower(${servicios.descripcion}) = lower(${descripcion})`));
      if (!sv) [sv] = await tx.insert(servicios).values({ clienteId: cid, descripcion, ordenCompra: o.referenciaCrm }).returning();
      const iva = monto.times(ivaPorcentaje).toDecimalPlaces(2);
      for (let i = 0; i < meses; i++) {
        const d = new Date(`${inicio.slice(0, 7)}-01T12:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() + i);
        const periodo = d.toISOString().slice(0, 10);
        const [ya] = await tx.select().from(cuotas).where(and(eq(cuotas.servicioId, sv.id), eq(cuotas.periodo, periodo)));
        if (ya) continue;
        await tx.insert(cuotas).values({ servicioId: sv.id, periodo, moneda: o.moneda, neto: monto.toFixed(2), iva: iva.toFixed(2), total: monto.plus(iva).toFixed(2) });
        creadas++;
      }
      return sv.id;
    };
    const servicioIds: string[] = [];
    if (mensual) servicioIds.push(await cargar(o.nombre.trim(), new Decimal(o.montoMensual!), o.meses!));
    // El monto único (implementación, licencias) va en una cuota sola en el primer mes
    if (unico) servicioIds.push(await cargar(`${o.nombre.trim()} — implementación`, new Decimal(o.montoUnico!), 1));
    return { clienteId, clienteNuevo, servicioIds, cuotasCreadas: creadas };
  }

  async sociedadDe(id: string) {
    const [s] = await this.dbs.db.select().from(sociedades).where(eq(sociedades.id, id));
    return s;
  }
}
