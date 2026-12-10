import { BadRequestException, Injectable } from '@nestjs/common';
import { ORDEN_CATEGORIAS_ERP, categoriaPorDefecto, cuadra, eerrDeGestion, esAsientoDeCierre, tipoCuentaErp } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { erpCuentas, erpImportaciones, erpIva, erpLineas, sociedades } from '../../db/esquema';
import { CajaService } from './caja.service';

export interface LineaDiario {
  fecha: string;
  asiento: number;
  cuenta: string;
  descripcion: string;
  debe: number;
  haber: number;
  tipo?: string | null;
  concepto?: string | null;
  comprobante?: string | null;
  numero?: string | null;
  departamento?: string | null;
  razonSocial?: string | null;
}

export interface FilaIva {
  fecha: string;
  comprobante?: string | null;
  letra?: string | null;
  numero?: string | null;
  razonSocial?: string | null;
  condicionIva?: string | null;
  cuit?: string | null;
  gravado: number;
  noGravado: number;
  iva: number;
  retIva: number;
  percIva: number;
  otros: number;
  total: number;
}

const ordenCategoria = (c: string | null) => {
  const i = c ? ORDEN_CATEGORIAS_ERP.indexOf(c) : -1;
  return (i < 0 ? 90 : i + 1) * 10;
};

/**
 * Contabilidad exportada del ERP (APPLYSYS): libro diario y libros IVA.
 * Cada importación reemplaza lo que había en el rango de fechas del archivo, así se puede
 * volver a exportar y subir el mismo período todas las veces que haga falta.
 */
@Injectable()
export class ErpService {
  constructor(
    private readonly dbs: DbService,
    private readonly caja: CajaService,
  ) {}

  private rango(fechas: string[]) {
    const ord = [...fechas].sort();
    return { desde: ord[0], hasta: ord.at(-1)! };
  }

  async importarDiario(tx: Tx, sociedadId: string, archivo: string | null, lineas: LineaDiario[]) {
    const c = cuadra(lineas.map((l) => ({ fecha: l.fecha, cuentaCodigo: l.cuenta, debe: l.debe, haber: l.haber })));
    if (c.diferencia.abs().gt(1)) throw new BadRequestException(`El diario no cuadra: debe ${c.debe.toFixed(2)} y haber ${c.haber.toFixed(2)}. Revisá que el archivo esté completo.`);
    const { desde, hasta } = this.rango(lineas.map((l) => l.fecha));

    // Plan de cuentas: agrega las cuentas nuevas y no toca la agrupación de las que ya existen
    const existentes = new Map((await tx.select().from(erpCuentas).where(eq(erpCuentas.sociedadId, sociedadId))).map((x) => [x.codigo, x]));
    const nuevas = new Map<string, string>();
    for (const l of lineas) if (!existentes.has(l.cuenta) && !nuevas.has(l.cuenta)) nuevas.set(l.cuenta, l.descripcion.trim());
    if (nuevas.size)
      await tx.insert(erpCuentas).values(
        [...nuevas].map(([codigo, descripcion]) => {
          const categoria = categoriaPorDefecto(codigo, descripcion);
          return { sociedadId, codigo, descripcion, tipo: tipoCuentaErp(codigo), categoria, subcategoria: categoria ? descripcion : null, orden: ordenCategoria(categoria) };
        }),
      );

    const borradas = await tx.delete(erpLineas).where(and(eq(erpLineas.sociedadId, sociedadId), gte(erpLineas.fecha, desde), lte(erpLineas.fecha, hasta))).returning({ id: erpLineas.id });
    const [imp] = await tx
      .insert(erpImportaciones)
      .values({ sociedadId, tipo: 'diario', archivo, desde, hasta, filas: lineas.length, totalDebe: c.debe.toFixed(2), totalHaber: c.haber.toFixed(2) })
      .returning();
    for (let i = 0; i < lineas.length; i += 1000)
      await tx.insert(erpLineas).values(
        lineas.slice(i, i + 1000).map((l) => ({
          sociedadId,
          fecha: l.fecha,
          asiento: l.asiento,
          cuentaCodigo: l.cuenta,
          debe: new Decimal(l.debe).toFixed(2),
          haber: new Decimal(l.haber).toFixed(2),
          tipo: l.tipo ?? null,
          concepto: l.concepto ?? null,
          comprobante: l.comprobante ?? null,
          numero: l.numero ?? null,
          departamento: l.departamento ?? null,
          razonSocial: l.razonSocial ?? null,
          importacionId: imp.id,
        })),
      );
    return { desde, hasta, lineas: lineas.length, reemplazadas: borradas.length, cuentasNuevas: nuevas.size, debe: c.debe.toFixed(2), haber: c.haber.toFixed(2) };
  }

  async importarIva(tx: Tx, sociedadId: string, libro: 'ventas' | 'compras', archivo: string | null, filas: FilaIva[]) {
    const { desde, hasta } = this.rango(filas.map((f) => f.fecha));
    const borradas = await tx.delete(erpIva).where(and(eq(erpIva.sociedadId, sociedadId), eq(erpIva.libro, libro), gte(erpIva.fecha, desde), lte(erpIva.fecha, hasta))).returning({ id: erpIva.id });
    const total = filas.reduce((a, f) => a.plus(f.total), new Decimal(0));
    const [imp] = await tx.insert(erpImportaciones).values({ sociedadId, tipo: `iva_${libro}`, archivo, desde, hasta, filas: filas.length, totalDebe: total.toFixed(2) }).returning();
    const d = (v: number) => new Decimal(v || 0).toFixed(2);
    await tx.insert(erpIva).values(
      filas.map((f) => ({
        sociedadId,
        libro,
        fecha: f.fecha,
        comprobante: f.comprobante ?? null,
        letra: f.letra ?? null,
        numero: f.numero ?? null,
        razonSocial: f.razonSocial ?? null,
        condicionIva: f.condicionIva ?? null,
        cuit: f.cuit ?? null,
        gravado: d(f.gravado),
        noGravado: d(f.noGravado),
        iva: d(f.iva),
        retIva: d(f.retIva),
        percIva: d(f.percIva),
        otros: d(f.otros),
        total: d(f.total),
        importacionId: imp.id,
      })),
    );
    return { desde, hasta, filas: filas.length, reemplazadas: borradas.length, total: total.toFixed(2) };
  }

  cuentas(sociedadId: string) {
    return this.dbs.db.select().from(erpCuentas).where(eq(erpCuentas.sociedadId, sociedadId)).orderBy(asc(erpCuentas.codigo));
  }

  importaciones(sociedadId: string) {
    return this.dbs.db.select().from(erpImportaciones).where(eq(erpImportaciones.sociedadId, sociedadId)).orderBy(desc(erpImportaciones.creadoEl)).limit(50);
  }

  /** Libro IVA del año: comprobantes y totales por mes. */
  async iva(sociedadId: string, libro: 'ventas' | 'compras', anio: number) {
    const filas = await this.dbs.db
      .select()
      .from(erpIva)
      .where(and(eq(erpIva.sociedadId, sociedadId), eq(erpIva.libro, libro), gte(erpIva.fecha, `${anio}-01-01`), lte(erpIva.fecha, `${anio}-12-31`)))
      .orderBy(asc(erpIva.fecha), asc(erpIva.numero));
    const meses = Array.from({ length: 12 }, () => ({ gravado: new Decimal(0), noGravado: new Decimal(0), iva: new Decimal(0), total: new Decimal(0), comprobantes: 0 }));
    for (const f of filas) {
      const m = meses[Number(f.fecha.slice(5, 7)) - 1];
      m.gravado = m.gravado.plus(f.gravado);
      m.noGravado = m.noGravado.plus(f.noGravado);
      m.iva = m.iva.plus(f.iva);
      m.total = m.total.plus(f.total);
      m.comprobantes++;
    }
    return { filas, meses: meses.map((m, i) => ({ mes: i + 1, comprobantes: m.comprobantes, gravado: m.gravado.toNumber(), noGravado: m.noGravado.toNumber(), iva: m.iva.toNumber(), total: m.total.toNumber() })) };
  }

  /**
   * EERR contable (devengado) a partir del diario del ERP. Usa la agrupación de cada cuenta de resultado;
   * deja afuera los asientos de apertura, cierre y refundición. En dólares, cada mes al BNA vendedor promedio.
   */
  async eerr(sociedadId: string | undefined, anio: number, moneda: 'local' | 'USD') {
    const db = this.dbs.db;
    const socs = (await db.select().from(sociedades)).filter((s) => !sociedadId || s.id === sociedadId);
    if (!sociedadId && moneda === 'local') moneda = 'USD';
    const rubros: { id: string; categoria: string; subcategoria: string; orden: number; excluirDelResultado: boolean }[] = [];
    const movs: { fecha: string; importe: Decimal.Value; rubroId: string | null }[] = [];
    const tcs: Record<string, (number | null)[]> = {};
    for (const s of socs) {
      const cuentas = await db.select().from(erpCuentas).where(and(eq(erpCuentas.sociedadId, s.id), inArray(erpCuentas.tipo, ['ingreso', 'egreso'])));
      if (!cuentas.length) continue;
      const porCodigo = new Map(cuentas.map((c) => [c.codigo, c]));
      for (const c of cuentas)
        if (c.categoria) {
          const sub = c.subcategoria || c.descripcion;
          const id = `${c.categoria}|${sub}`;
          if (!rubros.some((r) => r.id === id)) rubros.push({ id, categoria: c.categoria, subcategoria: sub, orden: c.orden, excluirDelResultado: false });
        }
      const lineas = await db
        .select({ fecha: erpLineas.fecha, cuenta: erpLineas.cuentaCodigo, debe: erpLineas.debe, haber: erpLineas.haber, concepto: erpLineas.concepto })
        .from(erpLineas)
        .where(and(eq(erpLineas.sociedadId, s.id), gte(erpLineas.fecha, `${anio}-01-01`), lte(erpLineas.fecha, `${anio}-12-31`), inArray(erpLineas.cuentaCodigo, [...porCodigo.keys()])));
      const destino = moneda === 'USD' ? 'USD' : s.monedaFuncional;
      const tc = destino !== s.monedaFuncional ? (tcs[s.monedaFuncional] ??= await this.caja.tcPromedioMensual(s.monedaFuncional, anio)) : null;
      for (const l of lineas) {
        if (esAsientoDeCierre(l.concepto)) continue;
        let v = new Decimal(l.haber).minus(l.debe);
        if (tc) {
          const t = tc[Number(l.fecha.slice(5, 7)) - 1];
          if (!t) continue;
          v = v.div(t);
        }
        const c = porCodigo.get(l.cuenta)!;
        movs.push({ fecha: l.fecha, importe: v, rubroId: c.categoria ? `${c.categoria}|${c.subcategoria || c.descripcion}` : null });
      }
    }
    const e = eerrDeGestion(movs, rubros, anio);
    const local = socs.length === 1 ? socs[0].monedaFuncional : 'USD';
    const ultima = sociedadId ? (await db.select({ hasta: sql<string>`max(${erpLineas.fecha})` }).from(erpLineas).where(eq(erpLineas.sociedadId, sociedadId)))[0]?.hasta ?? null : null;
    return {
      anio,
      fuente: 'erp' as const,
      datosHasta: ultima,
      moneda: moneda === 'USD' ? 'USD' : local,
      tipoCambio: socs.length === 1 ? (tcs[socs[0].monedaFuncional] ?? null) : null,
      ...e,
    };
  }
}
