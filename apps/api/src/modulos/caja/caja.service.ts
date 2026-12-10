import { BadRequestException, Injectable } from '@nestjs/common';
import { CONFIANZA_AUTOMATICA, claveConcepto, eerrDeGestion, sugerirRubro } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { cotizaciones, cuentasTesoreria, movimientosTesoreria, reglasRubro, rubrosGestion, sociedades } from '../../db/esquema';

export interface FilaMovimiento {
  cuenta: string;
  fecha: string;
  concepto?: string | null;
  detalle?: string | null;
  importe: number;
  categoria?: string | null;
  subcategoria?: string | null;
  nota?: string | null;
}

/** Orden en que se muestran las categorías del EERR (como en el Excel de EERR). */
export const ORDEN_CATEGORIAS = ['Ingresos', 'RRHH', 'Bancos', 'Impuestos', 'Oficinas', 'Seguros', 'Sistemas', 'Ventas', 'Legales / Contables', 'Gastos', 'Financieros', 'Pagos', 'Transferencias'];
const ordenDe = (categoria: string) => {
  const i = ORDEN_CATEGORIAS.findIndex((c) => c.toLowerCase() === categoria.toLowerCase());
  return (i < 0 ? 50 : i + 1) * 10;
};
/** Categorías que no son ingreso ni gasto (movimientos entre cuentas, aportes, retiros). */
const EXCLUIDAS = ['pagos', 'transferencias', 'aportes'];
const tipoDeCuenta = (nombre: string) => (/caja/i.test(nombre) ? 'caja' : /exterior/i.test(nombre) ? 'exterior' : /fima|fci|fondo/i.test(nombre) ? 'inversion' : /tarjeta|visa|amex/i.test(nombre) ? 'tarjeta' : 'banco');

/** Caja y bancos: movimientos, clasificación en rubros y EERR de gestión. */
@Injectable()
export class CajaService {
  constructor(private readonly dbs: DbService) {}

  async rubro(tx: Tx, categoria: string, subcategoria: string) {
    const [ya] = await tx.select().from(rubrosGestion).where(and(sql`lower(${rubrosGestion.categoria}) = lower(${categoria})`, sql`lower(${rubrosGestion.subcategoria}) = lower(${subcategoria})`));
    if (ya) return ya;
    const [r] = await tx.insert(rubrosGestion).values({ categoria, subcategoria, orden: ordenDe(categoria), excluirDelResultado: EXCLUIDAS.includes(categoria.toLowerCase()) }).returning();
    return r;
  }

  private async historia(tx: Tx, sociedadId: string) {
    return tx
      .select({ concepto: movimientosTesoreria.concepto, detalle: movimientosTesoreria.detalle, importe: movimientosTesoreria.importe, rubroId: movimientosTesoreria.rubroId })
      .from(movimientosTesoreria)
      .where(and(eq(movimientosTesoreria.sociedadId, sociedadId), isNotNull(movimientosTesoreria.rubroId)))
      .orderBy(desc(movimientosTesoreria.fecha))
      .limit(5000);
  }

  private async reglas(tx: Tx, sociedadId: string) {
    const rs = await tx.select().from(reglasRubro).where(and(eq(reglasRubro.sociedadId, sociedadId), eq(reglasRubro.activo, true))).orderBy(asc(reglasRubro.prioridad));
    return rs.map((r) => ({ patron: r.patron, signo: r.signo as 'ambos', rubroId: r.rubroId }));
  }

  /**
   * Importa movimientos (extracto o planilla). No duplica: cada movimiento tiene una clave
   * (cuenta, fecha, concepto, detalle, importe y orden entre iguales). Si trae categoría se usa;
   * si no, se clasifica solo cuando la confianza es alta.
   */
  async importar(tx: Tx, sociedadId: string, filas: FilaMovimiento[]) {
    const res = { nuevos: 0, repetidos: 0, clasificadosSolos: 0, sinClasificar: 0, cuentasNuevas: [] as string[] };
    const cuentasSoc = await tx.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.sociedadId, sociedadId));
    const cuentaDe = new Map(cuentasSoc.map((c) => [c.nombre.toLowerCase(), c.id]));
    const reglas = await this.reglas(tx, sociedadId);
    const historia = await this.historia(tx, sociedadId);
    const vistas = new Map<string, number>();
    for (const f of filas) {
      const nombre = f.cuenta.trim();
      let cuentaId = cuentaDe.get(nombre.toLowerCase());
      if (!cuentaId) {
        [{ id: cuentaId }] = await tx.insert(cuentasTesoreria).values({ sociedadId, nombre, tipo: tipoDeCuenta(nombre) }).returning({ id: cuentasTesoreria.id });
        cuentaDe.set(nombre.toLowerCase(), cuentaId);
        res.cuentasNuevas.push(nombre);
      }
      const concepto = (f.concepto || f.detalle || 'Movimiento').trim();
      const detalle = f.concepto ? (f.detalle?.trim() || null) : null;
      const importe = new Decimal(f.importe).toFixed(2);
      const base = `${f.fecha}|${concepto}|${detalle ?? ''}|${importe}`;
      const n = vistas.get(`${cuentaId}|${base}`) ?? 0;
      vistas.set(`${cuentaId}|${base}`, n + 1);
      const clave = `${base}|${n}`;
      let rubroId: string | null = null;
      let clasificadoPor: string | null = null;
      if (f.categoria && f.subcategoria) {
        rubroId = (await this.rubro(tx, f.categoria.trim(), f.subcategoria.trim())).id;
        clasificadoPor = 'importacion';
      } else {
        const s = sugerirRubro({ concepto, detalle, importe }, reglas, historia);
        if (s && s.confianza >= CONFIANZA_AUTOMATICA) {
          rubroId = s.rubroId;
          clasificadoPor = s.motivo;
        }
      }
      const [ins] = await tx
        .insert(movimientosTesoreria)
        .values({ sociedadId, cuentaTesoreriaId: cuentaId, fecha: f.fecha, concepto, detalle, importe, rubroId, clasificadoPor, nota: f.nota ?? null, origen: 'importado', claveImportacion: clave })
        .onConflictDoNothing()
        .returning({ id: movimientosTesoreria.id });
      if (!ins) {
        res.repetidos++;
        continue;
      }
      res.nuevos++;
      if (clasificadoPor === 'regla' || clasificadoPor === 'historia') res.clasificadosSolos++;
      if (!rubroId) res.sinClasificar++;
      if (rubroId) historia.unshift({ concepto, detalle, importe, rubroId });
    }
    return res;
  }

  async movimientos(sociedadId: string, f: { cuentaId?: string; desde?: string; hasta?: string; rubroId?: string; sinClasificar?: boolean; q?: string; limite?: number }) {
    const db = this.dbs.db;
    const cond = [eq(movimientosTesoreria.sociedadId, sociedadId)];
    if (f.cuentaId) cond.push(eq(movimientosTesoreria.cuentaTesoreriaId, f.cuentaId));
    if (f.desde) cond.push(gte(movimientosTesoreria.fecha, f.desde));
    if (f.hasta) cond.push(lte(movimientosTesoreria.fecha, f.hasta));
    if (f.rubroId) cond.push(eq(movimientosTesoreria.rubroId, f.rubroId));
    if (f.sinClasificar) cond.push(sql`${movimientosTesoreria.rubroId} is null`);
    if (f.q) cond.push(sql`(${movimientosTesoreria.concepto} || ' ' || coalesce(${movimientosTesoreria.detalle}, '') || ' ' || coalesce(${movimientosTesoreria.nota}, '')) ilike ${'%' + f.q + '%'}`);
    const filas = await db.select().from(movimientosTesoreria).where(and(...cond)).orderBy(desc(movimientosTesoreria.fecha), desc(movimientosTesoreria.creadoEl)).limit(f.limite ?? 1000);
    const sinRubro = filas.filter((m) => !m.rubroId);
    if (!sinRubro.length) return filas.map((m) => ({ ...m, sugerencia: null }));
    const [reglas, historia] = await Promise.all([this.reglas(db as unknown as Tx, sociedadId), this.historia(db as unknown as Tx, sociedadId)]);
    return filas.map((m) => ({ ...m, sugerencia: m.rubroId ? null : sugerirRubro(m, reglas, historia) }));
  }

  /** Clasifica varios movimientos en un rubro y, si se pide, crea la regla para los próximos. */
  async clasificar(tx: Tx, sociedadId: string, ids: string[], rubroId: string | null, regla?: { patron: string; signo: 'ingreso' | 'egreso' | 'ambos' }) {
    const movs = await tx.select().from(movimientosTesoreria).where(inArray(movimientosTesoreria.id, ids));
    if (movs.some((m) => m.sociedadId !== sociedadId)) throw new BadRequestException('Hay movimientos de otra sociedad');
    for (const m of movs) await tx.update(movimientosTesoreria).set({ rubroId, clasificadoPor: rubroId ? 'usuario' : null }).where(eq(movimientosTesoreria.id, m.id));
    if (regla && rubroId) {
      if (claveConcepto(regla.patron).length < 3) throw new BadRequestException('El texto de la regla tiene que tener al menos 3 letras');
      await tx.insert(reglasRubro).values({ sociedadId, patron: regla.patron.trim(), signo: regla.signo, rubroId });
    }
    return { clasificados: movs.length };
  }

  async saldos(sociedadId: string) {
    const db = this.dbs.db;
    const cs = await db.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.sociedadId, sociedadId)).orderBy(asc(cuentasTesoreria.nombre));
    // El saldo inicial es el saldo al cierre de su fecha: se le suman solo los movimientos posteriores
    const sumas = await db
      .select({
        id: movimientosTesoreria.cuentaTesoreriaId,
        total: sql<string>`coalesce(sum(${movimientosTesoreria.importe}) filter (where ${cuentasTesoreria.fechaSaldoInicial} is null or ${movimientosTesoreria.fecha} > ${cuentasTesoreria.fechaSaldoInicial}), 0)`,
        ultimo: sql<string>`max(${movimientosTesoreria.fecha})`,
        cantidad: sql<number>`count(*)`,
      })
      .from(movimientosTesoreria)
      .innerJoin(cuentasTesoreria, eq(cuentasTesoreria.id, movimientosTesoreria.cuentaTesoreriaId))
      .where(eq(movimientosTesoreria.sociedadId, sociedadId))
      .groupBy(movimientosTesoreria.cuentaTesoreriaId);
    return cs.map((c) => {
      const s = sumas.find((x) => x.id === c.id);
      return { ...c, saldo: new Decimal(c.saldoInicial).plus(s?.total ?? 0).toFixed(2), ultimoMovimiento: s?.ultimo ?? null, movimientos: Number(s?.cantidad ?? 0) };
    });
  }

  /** Tipo de cambio promedio de cada mes (unidades de moneda local por dólar). Si un mes no tiene cotizaciones, usa la última anterior. */
  async tcPromedioMensual(monedaLocal: string, anio: number): Promise<(number | null)[]> {
    const tipo = monedaLocal === 'MXN' ? 'DOF' : 'BNA_VENDEDOR';
    const filas = await this.dbs.db
      .select({ fecha: cotizaciones.fecha, valor: cotizaciones.valor })
      .from(cotizaciones)
      .where(and(eq(cotizaciones.moneda, 'USD'), eq(cotizaciones.monedaBase, monedaLocal), eq(cotizaciones.tipo, tipo), lte(cotizaciones.fecha, `${anio}-12-31`)))
      .orderBy(asc(cotizaciones.fecha));
    let ultimo: number | null = null;
    const anteriores = filas.filter((f) => f.fecha < `${anio}-01-01`);
    if (anteriores.length) ultimo = Number(anteriores.at(-1)!.valor);
    return Array.from({ length: 12 }, (_, i) => {
      const mes = `${anio}-${String(i + 1).padStart(2, '0')}`;
      const del = filas.filter((f) => f.fecha.startsWith(mes)).map((f) => Number(f.valor));
      if (del.length) ultimo = del.reduce((a, b) => a + b, 0) / del.length;
      return ultimo;
    });
  }

  /**
   * EERR de gestión de un año. Con una sociedad, en su moneda o en dólares; sin sociedad (consolidado), en dólares.
   * Cada movimiento se pasa a la moneda pedida con el tipo de cambio promedio de su mes.
   */
  async eerr(sociedadId: string | undefined, anio: number, moneda: 'local' | 'USD') {
    const db = this.dbs.db;
    const socs = (await db.select().from(sociedades)).filter((s) => !sociedadId || s.id === sociedadId);
    if (!sociedadId && moneda === 'local') moneda = 'USD';
    const rubros = await db.select().from(rubrosGestion);
    const convertidos: { fecha: string; importe: Decimal.Value; rubroId: string | null }[] = [];
    const tcs: Record<string, (number | null)[]> = {};
    for (const s of socs) {
      const movs = await db
        .select({ fecha: movimientosTesoreria.fecha, importe: movimientosTesoreria.importe, rubroId: movimientosTesoreria.rubroId, monedaCuenta: cuentasTesoreria.moneda })
        .from(movimientosTesoreria)
        .innerJoin(cuentasTesoreria, eq(cuentasTesoreria.id, movimientosTesoreria.cuentaTesoreriaId))
        .where(and(eq(movimientosTesoreria.sociedadId, s.id), gte(movimientosTesoreria.fecha, `${anio}-01-01`), lte(movimientosTesoreria.fecha, `${anio}-12-31`)));
      if (!movs.length) continue;
      const tc = (tcs[s.monedaFuncional] ??= await this.tcPromedioMensual(s.monedaFuncional, anio));
      for (const m of movs) {
        const t = tc[Number(m.fecha.slice(5, 7)) - 1];
        const destino = moneda === 'USD' ? 'USD' : s.monedaFuncional;
        let v = new Decimal(m.importe);
        if (m.monedaCuenta !== destino) {
          if (!t) continue; // sin tipo de cambio no se puede convertir
          v = destino === 'USD' ? v.div(t) : v.times(t);
        }
        convertidos.push({ fecha: m.fecha, importe: v, rubroId: m.rubroId });
      }
    }
    const e = eerrDeGestion(convertidos, rubros, anio);
    const local = socs.length === 1 ? socs[0].monedaFuncional : 'USD';
    return { anio, moneda: moneda === 'USD' ? 'USD' : local, tipoCambio: socs.length === 1 ? (tcs[socs[0].monedaFuncional] ?? (await this.tcPromedioMensual(socs[0].monedaFuncional, anio))) : null, ...e };
  }
}
