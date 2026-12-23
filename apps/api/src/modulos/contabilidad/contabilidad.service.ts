import { BadRequestException, Injectable } from '@nestjs/common';
import { asientoDeCobro, asientoDeComprobante, cierreYApertura, type ClaveCuenta, CLAVES_VENTAS, contraasiento, type LineaAsiento, type MapaCuentas, sumasYSaldos, validarAsiento } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { asientos, asientosLineas, cierresContables, clientes, cobros, cobrosMedios, comprobantes, cuentas, cuentasAutomaticas, cuentasTesoreria } from '../../db/esquema';

export const hoyAr = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

export interface NuevoAsiento {
  sociedadId: string;
  fecha: string;
  descripcion: string;
  origen?: 'manual' | 'comprobante' | 'cobro' | 'factura_compra' | 'pago' | 'anulacion' | 'applysys' | 'cierre' | 'apertura';
  origenId?: string | null;
  anulaA?: string | null;
  /** Solo el cierre y la apertura del ejercicio: una cuenta dada de baja con saldo también se cierra y se reabre. */
  admiteInactivas?: boolean;
  lineas: LineaAsiento[];
}

/** Libro diario: registra asientos (manuales y automáticos) y arma los libros y balances. */
@Injectable()
export class ContabilidadService {
  constructor(private readonly dbs: DbService) {}

  /** Cuentas de los asientos automáticos; null si a la sociedad le falta alguna de las pedidas (por ejemplo, no tiene plan de cuentas). */
  async mapa(tx: Tx, sociedadId: string, claves: ClaveCuenta[] = CLAVES_VENTAS): Promise<MapaCuentas | null> {
    const filas = await tx.select().from(cuentasAutomaticas).where(eq(cuentasAutomaticas.sociedadId, sociedadId));
    const m = Object.fromEntries(filas.map((f) => [f.clave, f.cuentaId])) as Partial<MapaCuentas>;
    return claves.every((k) => m[k]) ? (m as MapaCuentas) : null;
  }

  async cerradoHasta(tx: Tx, sociedadId: string): Promise<string | null> {
    const [c] = await tx.select().from(cierresContables).where(eq(cierresContables.sociedadId, sociedadId));
    return c?.cerradoHasta ?? null;
  }

  /** Valida y registra un asiento con el próximo número del ejercicio. */
  async registrar(tx: Tx, a: NuevoAsiento) {
    const errores = validarAsiento(a.lineas);
    if (errores.length) throw new BadRequestException(errores.join('. '));
    const cierre = await this.cerradoHasta(tx, a.sociedadId);
    if (cierre && a.fecha <= cierre) throw new BadRequestException(`La contabilidad está cerrada hasta el ${cierre.split('-').reverse().join('/')}: no se pueden registrar asientos con fecha anterior`);
    const ids = [...new Set(a.lineas.map((l) => l.cuentaId))];
    const cs = await tx.select().from(cuentas).where(inArray(cuentas.id, ids));
    if (cs.length !== ids.length || cs.some((c) => c.sociedadId !== a.sociedadId)) throw new BadRequestException('Hay cuentas que no son de esta sociedad');
    const mal = cs.find((c) => !c.imputable || (!c.activo && !a.admiteInactivas));
    if (mal) throw new BadRequestException(`La cuenta ${mal.codigo} ${mal.nombre} no recibe asientos (es un rubro o está inactiva)`);
    const ejercicio = Number(a.fecha.slice(0, 4));
    // Numeración correlativa sin huecos por sociedad y ejercicio
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${a.sociedadId + ':' + ejercicio}))`);
    const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${asientos.numero}), 0)` }).from(asientos).where(and(eq(asientos.sociedadId, a.sociedadId), eq(asientos.ejercicio, ejercicio)));
    const [as] = await tx
      .insert(asientos)
      .values({ sociedadId: a.sociedadId, ejercicio, numero: Number(max) + 1, fecha: a.fecha, descripcion: a.descripcion, origen: a.origen ?? 'manual', origenId: a.origenId ?? null, anulaA: a.anulaA ?? null })
      .returning();
    await tx.insert(asientosLineas).values(a.lineas.map((l, i) => ({ asientoId: as.id, orden: i + 1, cuentaId: l.cuentaId, debe: new Decimal(l.debe || 0).toFixed(2), haber: new Decimal(l.haber || 0).toFixed(2), detalle: l.detalle ?? null })));
    return as;
  }

  /** Anula con un contraasiento fechado hoy (o en la fecha indicada). El original queda marcado como anulado. */
  async anular(tx: Tx, asientoId: string, fecha = hoyAr()) {
    const [a] = await tx.select().from(asientos).where(eq(asientos.id, asientoId));
    if (!a) throw new BadRequestException('Asiento inexistente');
    if (a.anulado) throw new BadRequestException(`El asiento ${a.numero} ya está anulado`);
    if (a.origen === 'anulacion') throw new BadRequestException('Un contraasiento no se anula');
    const lineas = await tx.select().from(asientosLineas).where(eq(asientosLineas.asientoId, a.id)).orderBy(asc(asientosLineas.orden));
    const contra = await this.registrar(tx, { sociedadId: a.sociedadId, fecha: fecha < a.fecha ? a.fecha : fecha, descripcion: `Anulación del asiento ${a.numero}: ${a.descripcion}`, origen: 'anulacion', anulaA: a.id, lineas: contraasiento(lineas) });
    await tx.update(asientos).set({ anulado: true }).where(eq(asientos.id, a.id));
    return contra;
  }

  async anularPorOrigen(tx: Tx, origen: 'comprobante' | 'cobro', origenId: string) {
    const vivos = await tx.select().from(asientos).where(and(eq(asientos.origen, origen), eq(asientos.origenId, origenId), eq(asientos.anulado, false)));
    for (const a of vivos) await this.anular(tx, a.id);
  }

  /** Asiento automático de una factura/NC/ND. No hace nada si la sociedad no tiene plan o si ya está contabilizado. */
  async contabilizarComprobante(tx: Tx, comprobanteId: string) {
    const [c] = await tx.select({ c: comprobantes, cliente: clientes.nombre }).from(comprobantes).innerJoin(clientes, eq(clientes.id, comprobantes.clienteId)).where(eq(comprobantes.id, comprobanteId));
    if (!c || c.c.anulado || c.c.historico) return null;
    const m = await this.mapa(tx, c.c.sociedadId);
    if (!m) return null;
    const [ya] = await tx.select().from(asientos).where(and(eq(asientos.origen, 'comprobante'), eq(asientos.origenId, comprobanteId), eq(asientos.anulado, false)));
    if (ya) return ya;
    const nombre = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' }[c.c.tipo as 'FC'];
    return this.registrar(tx, {
      sociedadId: c.c.sociedadId,
      fecha: c.c.fecha,
      descripcion: `${nombre} ${c.c.letra ?? ''} ${c.c.numero} a ${c.cliente}`.replace(/\s+/g, ' '),
      origen: 'comprobante',
      origenId: c.c.id,
      lineas: asientoDeComprobante({ ...c.c, tipo: c.c.tipo as 'FC', cliente: c.cliente }, m),
    });
  }

  async contabilizarCobro(tx: Tx, cobroId: string) {
    const [c] = await tx.select({ c: cobros, cliente: clientes.nombre }).from(cobros).innerJoin(clientes, eq(clientes.id, cobros.clienteId)).where(eq(cobros.id, cobroId));
    if (!c || c.c.anulado || c.c.historico) return null;
    const m = await this.mapa(tx, c.c.sociedadId);
    if (!m) return null;
    const [ya] = await tx.select().from(asientos).where(and(eq(asientos.origen, 'cobro'), eq(asientos.origenId, cobroId), eq(asientos.anulado, false)));
    if (ya) return ya;
    const ms = await tx.select().from(cobrosMedios).where(eq(cobrosMedios.cobroId, cobroId));
    const medios = [];
    for (const x of ms) medios.push({ forma: x.forma, cuentaId: await this.cuentaContableDeTesoreria(tx, x.cuentaTesoreriaId), importe: x.importe });
    if (medios.some((x) => x.forma === 'cheque_tercero')) {
      const [v] = await tx.select().from(cuentasAutomaticas).where(and(eq(cuentasAutomaticas.sociedadId, c.c.sociedadId), eq(cuentasAutomaticas.clave, 'valores_a_depositar')));
      if (!v) throw new BadRequestException('Falta indicar en Contabilidad › Configuración la cuenta de Valores a depositar para los cheques de terceros');
      m.valores_a_depositar = v.cuentaId;
    }
    return this.registrar(tx, { sociedadId: c.c.sociedadId, fecha: c.c.fecha, descripcion: `Cobro ${c.c.numero ?? ''} de ${c.cliente}`.replace(/\s+/g, ' '), origen: 'cobro', origenId: c.c.id, lineas: asientoDeCobro({ ...c.c, cliente: c.cliente, cuentaBancoId: await this.cuentaContableDeTesoreria(tx, c.c.cuentaTesoreriaId), medios }, m) });
  }

  private async cuentaContableDeTesoreria(tx: Tx, id: string | null) {
    if (!id) return null;
    const [c] = await tx.select({ id: cuentasTesoreria.cuentaContableId }).from(cuentasTesoreria).where(eq(cuentasTesoreria.id, id));
    return c?.id ?? null;
  }

  /** Contabiliza los comprobantes y cobros que todavía no tienen asiento (por ejemplo, los cargados antes de este módulo). */
  async contabilizarPendientes(tx: Tx, sociedadId: string) {
    const cierre = await this.cerradoHasta(tx, sociedadId);
    const abierto = <T extends { fecha: string }>(x: T) => !cierre || x.fecha > cierre;
    const hechos = new Set((await tx.select({ o: asientos.origenId }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.anulado, false)))).map((a) => a.o));
    const comps = (await tx.select().from(comprobantes).where(and(eq(comprobantes.sociedadId, sociedadId), eq(comprobantes.anulado, false))).orderBy(asc(comprobantes.fecha))).filter((c) => !hechos.has(c.id) && abierto(c));
    const cobs = (await tx.select().from(cobros).where(and(eq(cobros.sociedadId, sociedadId), eq(cobros.anulado, false))).orderBy(asc(cobros.fecha))).filter((c) => !hechos.has(c.id) && abierto(c));
    for (const c of comps) await this.contabilizarComprobante(tx, c.id);
    for (const c of cobs) await this.contabilizarCobro(tx, c.id);
    return { comprobantes: comps.length, cobros: cobs.length };
  }

  // ── Cierre del ejercicio ──

  /**
   * Cierra el ejercicio como APPLYSYS (opción B): asiento de cierre al 31/12 que cancela todas las cuentas y asiento de
   * apertura al 01/01 que las reabre con el mismo saldo, incluidas las de resultado. Después cierra la contabilidad
   * hasta el 31/12 para que no entren asientos de ese año.
   */
  async cerrarEjercicio(tx: Tx, sociedadId: string, ejercicio: number) {
    const fin = `${ejercicio}-12-31`;
    const inicio = `${ejercicio + 1}-01-01`;
    const [ya] = await tx.select({ id: asientos.id }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.ejercicio, ejercicio), eq(asientos.origen, 'cierre'), eq(asientos.anulado, false)));
    if (ya) throw new BadRequestException(`El ejercicio ${ejercicio} ya está cerrado`);
    const cerrado = await this.cerradoHasta(tx, sociedadId);
    if (cerrado && cerrado >= fin) throw new BadRequestException(`La contabilidad está cerrada hasta el ${cerrado.split('-').reverse().join('/')}: reabrila hasta antes del 31/12/${ejercicio} para cerrar el ejercicio`);
    const ls = await tx
      .select({ cuentaId: asientosLineas.cuentaId, debe: asientosLineas.debe, haber: asientosLineas.haber })
      .from(asientosLineas)
      .innerJoin(asientos, eq(asientos.id, asientosLineas.asientoId))
      .where(and(eq(asientos.sociedadId, sociedadId), lte(asientos.fecha, fin)));
    const { cierre, apertura } = cierreYApertura(ls);
    if (!cierre.length) throw new BadRequestException(`No hay saldos al 31/12/${ejercicio}: no hay nada que cerrar`);
    const c = await this.registrar(tx, { sociedadId, fecha: fin, descripcion: `Asiento de Cierre del ejercicio ${ejercicio}`, origen: 'cierre', admiteInactivas: true, lineas: cierre });
    const a = await this.registrar(tx, { sociedadId, fecha: inicio, descripcion: `Asiento de Apertura del ejercicio ${ejercicio + 1}`, origen: 'apertura', admiteInactivas: true, lineas: apertura });
    await tx.insert(cierresContables).values({ sociedadId, cerradoHasta: fin }).onConflictDoUpdate({ target: cierresContables.sociedadId, set: { cerradoHasta: fin } });
    const total = apertura.reduce((s, l) => s.plus(l.debe), new Decimal(0)).toFixed(2);
    return { ejercicio, cierre: { numero: c.numero, fecha: fin, lineas: cierre.length }, apertura: { numero: a.numero, fecha: inicio, lineas: apertura.length }, total, cerradoHasta: fin };
  }

  /**
   * Deshace el cierre (por ejemplo, para repetir la copia de APPLYSYS): borra el asiento de cierre y el de apertura y
   * reabre la contabilidad. Solo mientras el ejercicio nuevo no tenga otros asientos.
   */
  async reabrirEjercicio(tx: Tx, sociedadId: string, ejercicio: number) {
    const propios = await tx.select().from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.anulado, false), inArray(asientos.origen, ['cierre', 'apertura']), inArray(asientos.ejercicio, [ejercicio, ejercicio + 1])));
    const cierre = propios.find((x) => x.origen === 'cierre' && x.ejercicio === ejercicio);
    const apertura = propios.find((x) => x.origen === 'apertura' && x.ejercicio === ejercicio + 1);
    if (!cierre) throw new BadRequestException(`El ejercicio ${ejercicio} no está cerrado`);
    const [otros] = await tx.select({ n: sql<number>`count(*)` }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.ejercicio, ejercicio + 1), sql`${asientos.origen} <> 'apertura'`));
    if (Number(otros.n) > 0) throw new BadRequestException(`El ejercicio ${ejercicio + 1} ya tiene asientos: el cierre de ${ejercicio} no se puede deshacer`);
    const ids = [cierre.id, ...(apertura ? [apertura.id] : [])];
    await tx.delete(asientosLineas).where(inArray(asientosLineas.asientoId, ids));
    await tx.delete(asientos).where(inArray(asientos.id, ids));
    await tx.delete(cierresContables).where(eq(cierresContables.sociedadId, sociedadId));
    return { ejercicio, reabierto: true };
  }

  // ── Libros y balances ──

  async diario(sociedadId: string, desde: string, hasta: string) {
    const db = this.dbs.db;
    const as = await db.select().from(asientos).where(and(eq(asientos.sociedadId, sociedadId), gte(asientos.fecha, desde), lte(asientos.fecha, hasta))).orderBy(asc(asientos.fecha), asc(asientos.numero));
    if (!as.length) return [];
    const ls = await db.select({ l: asientosLineas, codigo: cuentas.codigo, cuenta: cuentas.nombre }).from(asientosLineas).innerJoin(cuentas, eq(cuentas.id, asientosLineas.cuentaId)).where(inArray(asientosLineas.asientoId, as.map((a) => a.id))).orderBy(asc(asientosLineas.orden));
    return as.map((a) => ({ ...a, lineas: ls.filter((l) => l.l.asientoId === a.id).map((l) => ({ cuentaId: l.l.cuentaId, codigo: l.codigo, cuenta: l.cuenta, debe: l.l.debe, haber: l.l.haber, detalle: l.l.detalle })) }));
  }

  /** Mayor de una cuenta: saldo anterior al período y cada movimiento con el saldo acumulado (signo deudor). */
  async mayor(cuentaId: string, desde: string, hasta: string) {
    const db = this.dbs.db;
    const [cuenta] = await db.select().from(cuentas).where(eq(cuentas.id, cuentaId));
    if (!cuenta) throw new BadRequestException('Cuenta inexistente');
    const [ant] = await db
      .select({ d: sql<string>`coalesce(sum(${asientosLineas.debe}),0)`, h: sql<string>`coalesce(sum(${asientosLineas.haber}),0)` })
      .from(asientosLineas)
      .innerJoin(asientos, eq(asientos.id, asientosLineas.asientoId))
      .where(and(eq(asientosLineas.cuentaId, cuentaId), lt(asientos.fecha, desde)));
    const movs = await db
      .select({ fecha: asientos.fecha, numero: asientos.numero, descripcion: asientos.descripcion, detalle: asientosLineas.detalle, debe: asientosLineas.debe, haber: asientosLineas.haber, asientoId: asientos.id })
      .from(asientosLineas)
      .innerJoin(asientos, eq(asientos.id, asientosLineas.asientoId))
      .where(and(eq(asientosLineas.cuentaId, cuentaId), gte(asientos.fecha, desde), lte(asientos.fecha, hasta)))
      .orderBy(asc(asientos.fecha), asc(asientos.numero), asc(asientosLineas.orden));
    let saldo = new Decimal(ant.d).minus(ant.h);
    const saldoAnterior = saldo.toFixed(2);
    return { cuenta, saldoAnterior, movimientos: movs.map((m) => ({ ...m, saldo: (saldo = saldo.plus(m.debe).minus(m.haber)).toFixed(2) })), saldoFinal: saldo.toFixed(2) };
  }

  /** Balance de sumas y saldos de todas las cuentas con movimiento en el período. */
  async sumasYSaldos(sociedadId: string, desde: string, hasta: string) {
    const db = this.dbs.db;
    const ls = await db
      .select({ cuentaId: asientosLineas.cuentaId, debe: asientosLineas.debe, haber: asientosLineas.haber })
      .from(asientosLineas)
      .innerJoin(asientos, eq(asientos.id, asientosLineas.asientoId))
      // El asiento de cierre deja todo en cero: las sumas y saldos se muestran sin él (como APPLYSYS)
      .where(and(eq(asientos.sociedadId, sociedadId), gte(asientos.fecha, desde), lte(asientos.fecha, hasta), sql`${asientos.origen} <> 'cierre'`));
    const plan = await db.select().from(cuentas).where(eq(cuentas.sociedadId, sociedadId));
    const filas = sumasYSaldos(ls).map((f) => {
      const c = plan.find((p) => p.id === f.cuentaId)!;
      return { cuentaId: f.cuentaId, codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, debe: f.debe.toFixed(2), haber: f.haber.toFixed(2), saldoDeudor: f.saldoDeudor.toFixed(2), saldoAcreedor: f.saldoAcreedor.toFixed(2) };
    });
    return filas.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
  }

  /** Libro IVA Ventas: comprobantes del período en pesos (las NC restan). */
  async ivaVentas(sociedadId: string, desde: string, hasta: string) {
    const db = this.dbs.db;
    const filas = await db
      .select({ c: comprobantes, cliente: clientes.razonSocial, nombre: clientes.nombre, cuit: clientes.identificacionFiscal, condicion: clientes.condicionIva })
      .from(comprobantes)
      .innerJoin(clientes, eq(clientes.id, comprobantes.clienteId))
      .where(and(eq(comprobantes.sociedadId, sociedadId), eq(comprobantes.anulado, false), gte(comprobantes.fecha, desde), lte(comprobantes.fecha, hasta)))
      .orderBy(asc(comprobantes.fecha), asc(comprobantes.numero));
    return filas.map(({ c, cliente, nombre, cuit, condicion }) => {
      const signo = c.tipo === 'NC' ? -1 : 1;
      const iva = new Decimal(c.iva).times(c.tipoCambio).toDecimalPlaces(2);
      const total = new Decimal(c.totalLocal);
      const neto = total.minus(iva);
      const exportacion = c.letra === 'E';
      return {
        id: c.id,
        fecha: c.fecha,
        tipo: c.tipo,
        letra: c.letra,
        numero: c.numero,
        cliente: cliente || nombre,
        cuit: cuit ?? '',
        condicionIva: condicion ?? '',
        netoGravado: (exportacion ? new Decimal(0) : neto).times(signo).toFixed(2),
        exportacion: (exportacion ? neto : new Decimal(0)).times(signo).toFixed(2),
        iva: iva.times(signo).toFixed(2),
        total: total.times(signo).toFixed(2),
        cae: c.cae,
      };
    });
  }
}
