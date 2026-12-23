import { BadRequestException, Injectable } from '@nestjs/common';
import { agruparDiario, aplicarPorAntiguedad, CUENTA_PROPIA_PROVEEDOR, historicosDelDiario, type LineaDiarioApplysys } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../comun/db.service';
import {
  asientos,
  asientosLineas,
  clientes,
  cobros,
  cobrosAplicaciones,
  comprobantes,
  cuentas,
  cuentasAutomaticas,
  cuentasTesoreria,
  cuotas,
  cuotasComprobantes,
  erpCuentas,
  erpLineas,
  facturasCompra,
  facturasCompraLineas,
  pagos,
  pagosAplicaciones,
  pagosMedios,
  proveedores,
  servicios,
} from '../../db/esquema';
import { ContabilidadService } from './contabilidad.service';

export interface OpcionesCopia {
  /** Plan de cuentas completo de APPLYSYS (con rubros). Si no viene, se usan las cuentas del diario importado. */
  plan?: { codigo: string; nombre: string; imputable: boolean }[];
  /** Cómo se llama en la app cada cliente de APPLYSYS (razón social de APPLYSYS → nombre en la app). */
  clientes?: { razonSocial: string; nombre?: string | null; cuit?: string | null; razonSocialLegal?: string | null }[];
  /** Saldo al 31/12/2025 de cada cliente y proveedor (APPLYSYS lo trae consolidado en la apertura). */
  saldosIniciales?: { clientes?: { razonSocial: string; importe: number }[]; proveedores?: { razonSocial: string; importe: number }[] };
  /**
   * Lo que APPLYSYS muestra hoy a pagar a cada proveedor ("Comprobantes a Pagar"). Con esto el saldo inicial de cada
   * proveedor se calcula para que su cuenta corriente termine igual que en APPLYSYS. Reemplaza saldosIniciales.proveedores.
   */
  aPagarHoy?: { razonSocial: string; importe: number }[];
  /** Cartera de proveedores de APPLYSYS: completa CUIT, razón social, IVA, plazo y Ganancias de los que no los tienen. */
  proveedoresCartera?: { razonSocial: string; razonSocialLegal?: string | null; cuit?: string | null; condicionIva?: string | null; plazoPagoDias?: number | null; inscriptoGanancias?: boolean | null; email?: string | null }[];
}

/** Cuentas automáticas de la app con las cuentas de APPLYSYS de Pizquiz. */
const AUTOMATICAS_APPLYSYS: Record<string, string> = {
  deudores_ventas: '1131',
  ventas: '411',
  ventas_exterior: '411',
  iva_debito: '21711',
  dif_cambio_positiva: '421',
  banco: '1120',
  ret_iva: '11412',
  ret_ganancias: '11512',
  ret_suss: '11541',
  ret_iibb: '11533',
  proveedores: '21111',
  iva_credito: '11411',
  percepcion_iva: '11413',
  percepcion_iibb: '11535',
  retenciones_a_depositar: '21713',
  valores_a_depositar: '1115',
};

/** Tipo de cuenta por el primer dígito del código de APPLYSYS. */
function tipoPorCodigo(codigo: string): 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'egreso' {
  return ({ '1': 'activo', '2': 'pasivo', '3': 'patrimonio', '4': 'ingreso', '5': 'egreso', '6': 'egreso' } as const)[codigo[0] as '1'] ?? 'patrimonio';
}

/** Cuenta contable de APPLYSYS de cada cuenta de Caja y bancos, por su nombre. */
function cuentaDeTesoreria(nombre: string, moneda: string): string | null {
  const n = nombre.toLowerCase();
  if (/fba|fima|fondo|money|premium|fci|plazo/.test(n)) return '1117';
  if (/caja/.test(n)) return '1110';
  if (/galicia/.test(n)) return '1122';
  if (/santander/.test(n)) return moneda === 'ARS' ? '1118' : '1119';
  if (/bbva|franc/.test(n)) return moneda === 'ARS' ? '1120' : '1121';
  return null;
}

const normal = (s: string | null | undefined) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(s\.?\s?a\.?\s?u?|s\.?r\.?l\.?|sa|srl|sas|pq|sociedad anonima)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Copia 2026 de APPLYSYS a la app: adopta su plan de cuentas, copia el libro diario como asientos y arma los
 * comprobantes históricos de ventas y compras (sin asiento propio). Se puede repetir: borra la copia anterior.
 */
@Injectable()
export class CopiaApplysysService {
  constructor(private readonly conta: ContabilidadService) {}

  async copiar(tx: Tx, sociedadId: string, op: OpcionesCopia = {}) {
    const ajenos = await tx.select({ n: sql<number>`count(*)` }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), sql`${asientos.origen} not in ('applysys')`, eq(asientos.anulado, false)));
    if (Number(ajenos[0].n) > 0) {
      const [cierre] = await tx.select({ ejercicio: asientos.ejercicio }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.origen, 'cierre'), eq(asientos.anulado, false)));
      if (cierre) throw new BadRequestException(`El ejercicio ${cierre.ejercicio} está cerrado: reabrilo (Contabilidad › Configuración) antes de volver a copiar APPLYSYS`);
      throw new BadRequestException('La contabilidad de la app ya tiene asientos propios: la copia de APPLYSYS se hace antes de empezar a operar');
    }

    // Al repetir la copia (como el 31/12) se reusa lo de la copia anterior que no cambia: el plan completo y los
    // saldos de los clientes al 31/12/2025. Así se puede copiar desde la app subiendo solo los Excel de APPLYSYS.
    const [previa] = await tx.select({ n: sql<number>`count(*)` }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.origen, 'applysys')));
    if (Number(previa.n) > 0) {
      if (!op.plan) op = { ...op, plan: (await tx.select().from(cuentas).where(and(eq(cuentas.sociedadId, sociedadId), eq(cuentas.activo, true)))).map((c) => ({ codigo: c.codigo, nombre: c.nombre, imputable: c.imputable })) };
      if (!op.saldosIniciales?.clientes) {
        const saldos = await tx
          .select({ tipo: comprobantes.tipo, total: comprobantes.total, nombre: clientes.nombre, nombreApplysys: clientes.nombreApplysys })
          .from(comprobantes)
          .innerJoin(clientes, eq(clientes.id, comprobantes.clienteId))
          .where(and(eq(comprobantes.sociedadId, sociedadId), eq(comprobantes.historico, true), sql`${comprobantes.numero} like 'SALDO-2025%'`));
        op = { ...op, saldosIniciales: { ...op.saldosIniciales, clientes: saldos.map((x) => ({ razonSocial: x.nombreApplysys ?? x.nombre, importe: Number(x.total) * (x.tipo === 'NC' ? -1 : 1) })) } };
      }
    }

    // ── 1. Plan de cuentas de APPLYSYS ──
    const planErp = await tx.select().from(erpCuentas).where(eq(erpCuentas.sociedadId, sociedadId));
    if (!planErp.length) throw new BadRequestException('Primero importá el libro diario de APPLYSYS en Datos del ERP');
    const existentes = new Map((await tx.select().from(cuentas).where(eq(cuentas.sociedadId, sociedadId))).map((c) => [c.codigo, c]));
    const tipoErp = new Map(planErp.map((c) => [c.codigo, c.tipo]));
    const planApplysys = new Map<string, { nombre: string; imputable: boolean }>();
    for (const c of op.plan ?? []) planApplysys.set(c.codigo.trim(), { nombre: c.nombre, imputable: c.imputable });
    for (const c of planErp) if (!planApplysys.has(c.codigo)) planApplysys.set(c.codigo, { nombre: c.descripcion, imputable: true });
    for (const [codigo, c] of planApplysys) {
      const nombre = c.nombre.replace(/\s+/g, ' ').trim();
      const tipo = tipoErp.get(codigo) ?? tipoPorCodigo(codigo);
      const ya = existentes.get(codigo);
      if (ya) await tx.update(cuentas).set({ nombre, tipo, imputable: c.imputable, activo: true }).where(eq(cuentas.id, ya.id));
      else await tx.insert(cuentas).values({ sociedadId, codigo, nombre, tipo, imputable: c.imputable });
    }
    const plan = new Map((await tx.select().from(cuentas).where(eq(cuentas.sociedadId, sociedadId))).map((c) => [c.codigo, c]));
    const codigosErp = new Set(planApplysys.keys());
    // Las cuentas del plan base que no son de APPLYSYS dejan de ofrecerse (los rubros quedan)
    // Con el plan completo de APPLYSYS también se desactivan los rubros del plan base
    const base = [...plan.values()].filter((c) => !codigosErp.has(c.codigo) && c.activo && (c.imputable || (op.plan?.length ?? 0) > 0));
    if (base.length) await tx.update(cuentas).set({ activo: false }).where(inArray(cuentas.id, base.map((c) => c.id)));
    for (const [clave, codigo] of Object.entries(AUTOMATICAS_APPLYSYS)) {
      const cuenta = plan.get(codigo);
      if (!cuenta) continue;
      const [ya] = await tx.select().from(cuentasAutomaticas).where(and(eq(cuentasAutomaticas.sociedadId, sociedadId), eq(cuentasAutomaticas.clave, clave)));
      if (ya) await tx.update(cuentasAutomaticas).set({ cuentaId: cuenta.id }).where(eq(cuentasAutomaticas.id, ya.id));
      else await tx.insert(cuentasAutomaticas).values({ sociedadId, clave, cuentaId: cuenta.id });
    }
    for (const t of await tx.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.sociedadId, sociedadId))) {
      const codigo = cuentaDeTesoreria(t.nombre, t.moneda);
      if (codigo && plan.get(codigo)) await tx.update(cuentasTesoreria).set({ cuentaContableId: plan.get(codigo)!.id }).where(eq(cuentasTesoreria.id, t.id));
    }

    // ── 2. Borra la copia anterior ──
    await this.borrarCopia(tx, sociedadId);

    // ── 3. Libro diario ──
    const lineas: LineaDiarioApplysys[] = (await tx.select().from(erpLineas).where(eq(erpLineas.sociedadId, sociedadId)).orderBy(asc(erpLineas.fecha), asc(erpLineas.asiento))).map((l) => ({
      fecha: l.fecha,
      asiento: l.asiento,
      cuentaCodigo: l.cuentaCodigo,
      debe: l.debe,
      haber: l.haber,
      tipo: l.tipo,
      concepto: l.concepto,
      comprobante: l.comprobante,
      numero: l.numero,
      razonSocial: l.razonSocial,
    }));
    const grupos = agruparDiario(lineas);
    let asientosCopiados = 0;
    for (const g of grupos) {
      if (g.lineas.filter((l) => !new Decimal(l.debe).minus(l.haber).isZero()).length < 2) continue;
      asientosCopiados++;
      const primera = g.lineas.find((l) => l.comprobante || l.concepto) ?? g.lineas[0];
      const titulo = [primera.concepto, primera.numero, g.razonSocial].filter(Boolean).join(' · ');
      await this.conta.registrar(tx, {
        sociedadId,
        fecha: g.fecha,
        descripcion: `${titulo || 'Asiento'} (APPLYSYS asiento ${g.asiento})`,
        origen: 'applysys',
        // Cada línea va al debe o al haber por su saldo (APPLYSYS a veces trae negativos o ceros)
        lineas: g.lineas
          .map((l) => ({ l, neto: new Decimal(l.debe).minus(l.haber) }))
          .filter((x) => !x.neto.isZero())
          .map(({ l, neto }) => ({
            cuentaId: plan.get(l.cuentaCodigo)!.id,
            debe: neto.gt(0) ? neto.toFixed(2) : '0',
            haber: neto.lt(0) ? neto.neg().toFixed(2) : '0',
            detalle: [l.comprobante, l.numero, l.razonSocial].filter(Boolean).join(' ') || null,
          })),
      });
    }

    // ── 4. Comprobantes históricos ──
    const h = historicosDelDiario(grupos);
    const resultado = await this.historicos(tx, sociedadId, h, op, plan);
    const proveedoresCompletados = await this.completarProveedores(tx, sociedadId, op.proveedoresCartera ?? []);
    const [tot] = await tx
      .select({ debe: sql<string>`coalesce(sum(${asientosLineas.debe}), 0)`, haber: sql<string>`coalesce(sum(${asientosLineas.haber}), 0)` })
      .from(asientosLineas)
      .innerJoin(asientos, eq(asientos.id, asientosLineas.asientoId))
      .where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.origen, 'applysys')));
    return {
      cuentas: planApplysys.size,
      cuentasBaseDesactivadas: base.length,
      asientos: asientosCopiados,
      desde: lineas[0]?.fecha ?? null,
      hasta: lineas.at(-1)?.fecha ?? null,
      aperturaDeudores: h.aperturaDeudores.toFixed(2),
      aperturaProveedores: h.aperturaProveedores.toFixed(2),
      debe: new Decimal(tot.debe).toFixed(2),
      haber: new Decimal(tot.haber).toFixed(2),
      proveedoresCompletados,
      ...resultado,
    };
  }

  /**
   * Completa los proveedores con la cartera de APPLYSYS (por el nombre de APPLYSYS). Solo los que todavía no tienen
   * CUIT, para no pisar lo que alguien cargó a mano. La retención de Ganancias no se toca: se define en la app.
   */
  private async completarProveedores(tx: Tx, sociedadId: string, cartera: NonNullable<OpcionesCopia['proveedoresCartera']>) {
    if (!cartera.length) return 0;
    const porNombre = new Map(cartera.map((c) => [normal(c.razonSocial), c]));
    let n = 0;
    for (const p of await tx.select().from(proveedores).where(eq(proveedores.sociedadId, sociedadId))) {
      if (p.identificacionFiscal) continue;
      const c = porNombre.get(normal(p.nombre)) ?? (p.razonSocial ? porNombre.get(normal(p.razonSocial)) : undefined);
      if (!c) continue;
      await tx
        .update(proveedores)
        .set({
          ...(c.cuit ? { identificacionFiscal: c.cuit } : {}),
          ...(c.razonSocialLegal ? { razonSocial: c.razonSocialLegal } : {}),
          ...(c.condicionIva ? { condicionIva: c.condicionIva } : {}),
          ...(c.plazoPagoDias !== null && c.plazoPagoDias !== undefined ? { plazoPagoDias: c.plazoPagoDias } : {}),
          ...(c.inscriptoGanancias !== null && c.inscriptoGanancias !== undefined ? { inscriptoGanancias: c.inscriptoGanancias } : {}),
          ...(c.email && !p.email ? { email: c.email } : {}),
        })
        .where(eq(proveedores.id, p.id));
      n++;
    }
    return n;
  }

  /** Borra los asientos copiados y los comprobantes históricos (con sus aplicaciones). */
  async borrarCopia(tx: Tx, sociedadId: string) {
    const as = (await tx.select({ id: asientos.id }).from(asientos).where(and(eq(asientos.sociedadId, sociedadId), eq(asientos.origen, 'applysys')))).map((a) => a.id);
    for (let i = 0; i < as.length; i += 500) {
      const lote = as.slice(i, i + 500);
      await tx.delete(asientosLineas).where(inArray(asientosLineas.asientoId, lote));
      await tx.delete(asientos).where(inArray(asientos.id, lote));
    }
    const comps = (await tx.select({ id: comprobantes.id }).from(comprobantes).where(and(eq(comprobantes.sociedadId, sociedadId), eq(comprobantes.historico, true)))).map((c) => c.id);
    const cobs = (await tx.select({ id: cobros.id }).from(cobros).where(and(eq(cobros.sociedadId, sociedadId), eq(cobros.historico, true)))).map((c) => c.id);
    if (cobs.length) await tx.delete(cobrosAplicaciones).where(inArray(cobrosAplicaciones.cobroId, cobs));
    if (comps.length) {
      await tx.delete(cobrosAplicaciones).where(inArray(cobrosAplicaciones.comprobanteId, comps));
      await tx.delete(cuotasComprobantes).where(inArray(cuotasComprobantes.comprobanteId, comps));
      await tx.update(comprobantes).set({ aplicaA: null }).where(inArray(comprobantes.aplicaA, comps));
      await tx.delete(comprobantes).where(inArray(comprobantes.id, comps));
    }
    if (cobs.length) await tx.delete(cobros).where(inArray(cobros.id, cobs));
    const fcs = (await tx.select({ id: facturasCompra.id }).from(facturasCompra).where(and(eq(facturasCompra.sociedadId, sociedadId), eq(facturasCompra.historico, true)))).map((c) => c.id);
    const pgs = (await tx.select({ id: pagos.id }).from(pagos).where(and(eq(pagos.sociedadId, sociedadId), eq(pagos.historico, true)))).map((c) => c.id);
    if (pgs.length) await tx.delete(pagosAplicaciones).where(inArray(pagosAplicaciones.pagoId, pgs));
    if (pgs.length) await tx.delete(pagosMedios).where(inArray(pagosMedios.pagoId, pgs));
    if (fcs.length) {
      await tx.delete(pagosAplicaciones).where(inArray(pagosAplicaciones.facturaCompraId, fcs));
      await tx.delete(facturasCompraLineas).where(inArray(facturasCompraLineas.facturaId, fcs));
      await tx.update(facturasCompra).set({ aplicaA: null }).where(inArray(facturasCompra.aplicaA, fcs));
      await tx.delete(facturasCompra).where(inArray(facturasCompra.id, fcs));
    }
    if (pgs.length) await tx.delete(pagos).where(inArray(pagos.id, pgs));
  }

  private async historicos(tx: Tx, sociedadId: string, h: ReturnType<typeof historicosDelDiario>, op: OpcionesCopia, plan: Map<string, { id: string }>) {
    // Clientes: por el nombre que indica el usuario, o por la razón social de APPLYSYS; si no existe, se crea
    const cls = await tx.select().from(clientes).where(eq(clientes.sociedadId, sociedadId));
    const porNombre = new Map(cls.map((c) => [normal(c.nombre), c.id]));
    for (const c of cls) if (c.razonSocial) porNombre.set(normal(c.razonSocial), c.id);
    // El nombre de APPLYSYS guardado manda: "AMX (CLARO)PQ" es Claro aunque la razón social sea otra
    for (const c of cls) if (c.nombreApplysys) porNombre.set(normal(c.nombreApplysys), c.id);
    const conNombreApplysys = new Set(cls.filter((c) => c.nombreApplysys).map((c) => c.id));
    const alias = new Map((op.clientes ?? []).map((c) => [normal(c.razonSocial), c]));
    const clientesCreados: string[] = [];
    const clienteDe = async (razonOriginal: string) => {
      const razon = razonOriginal || 'Sin cliente (APPLYSYS)';
      const a = alias.get(normal(razon));
      const id = porNombre.get(normal(a?.nombre ?? razon)) ?? porNombre.get(normal(razon));
      if (id) {
        if (!conNombreApplysys.has(id) && razonOriginal) {
          await tx.update(clientes).set({ nombreApplysys: razonOriginal }).where(eq(clientes.id, id));
          conNombreApplysys.add(id);
        }
        if (a?.cuit || a?.razonSocialLegal) await tx.update(clientes).set({ ...(a.cuit ? { identificacionFiscal: a.cuit } : {}), ...(a.razonSocialLegal ? { razonSocial: a.razonSocialLegal } : {}) }).where(and(eq(clientes.id, id), sql`${clientes.identificacionFiscal} is null`));
        return id;
      }
      const [n] = await tx
        .insert(clientes)
        .values({ sociedadId, nombre: a?.nombre ?? razon, razonSocial: a?.razonSocialLegal ?? razon, nombreApplysys: razonOriginal || null, identificacionFiscal: a?.cuit ?? null, monedaFacturacion: 'ARS', condicionIva: 'Responsable inscripto' })
        .returning();
      porNombre.set(normal(n.nombre), n.id);
      porNombre.set(normal(razon), n.id);
      clientesCreados.push(n.nombre);
      return n.id;
    };

    // Proveedores: por nombre o razón social; si no existe, se crea
    const pvs = await tx.select().from(proveedores).where(eq(proveedores.sociedadId, sociedadId));
    const provPorNombre = new Map<string, string>();
    for (const p of pvs) for (const k of [p.nombre, p.razonSocial]) if (k) provPorNombre.set(normal(k), p.id);
    const proveedoresCreados: string[] = [];
    const proveedorDe = async (razonOriginal: string) => {
      const razon = razonOriginal || 'Sin proveedor (APPLYSYS)';
      const id = provPorNombre.get(normal(razon));
      if (id) return id;
      const [n] = await tx.insert(proveedores).values({ sociedadId, nombre: razon, razonSocial: razonOriginal || null, sueldos: razon.replace(/\s+/g, ' ').trim().toUpperCase() in CUENTA_PROPIA_PROVEEDOR }).returning();
      provPorNombre.set(normal(razon), n.id);
      proveedoresCreados.push(n.nombre);
      return n.id;
    };

    const s2 = (v: Decimal.Value) => new Decimal(v).toFixed(2);
    const usados = new Set<string>();
    const unico = (clave: string, numero: string) => {
      let n = numero;
      for (let i = 2; usados.has(`${clave}|${n}`); i++) n = `${numero}/${i}`;
      usados.add(`${clave}|${n}`);
      return n;
    };

    // ── Ventas ──
    const saldoInicialClientes = (op.saldosIniciales?.clientes ?? []).filter((x) => x.importe !== 0);
    const ventas = [
      ...saldoInicialClientes.map((x) => ({ fecha: '2026-01-01', razonSocial: x.razonSocial, tipo: (x.importe > 0 ? 'FC' : 'NC') as 'FC' | 'NC', letra: null, numero: 'SALDO-2025', neto: new Decimal(Math.abs(x.importe)), iva: new Decimal(0), total: new Decimal(Math.abs(x.importe)), detalle: 'Saldo al 31/12/2025 (APPLYSYS)' })),
      ...h.ventas,
    ];
    const compsIds: { id: string; clienteId: string; fecha: string; total: Decimal; signo: 1 | -1; tipo: string }[] = [];
    for (const v of ventas) {
      const clienteId = await clienteDe(v.razonSocial);
      const [c] = await tx
        .insert(comprobantes)
        .values({ sociedadId, clienteId, tipo: v.tipo, letra: v.letra, numero: unico(`${v.tipo}${v.letra}`, v.numero), fecha: v.fecha, vencimiento: v.fecha, moneda: 'ARS', tipoCambio: '1', neto: s2(v.neto), iva: s2(v.iva), total: s2(v.total), totalLocal: s2(v.total), detalle: v.detalle, fce: v.numero.startsWith('0007-'), historico: true })
        .returning({ id: comprobantes.id });
      compsIds.push({ id: c.id, clienteId, fecha: v.fecha, total: v.total, signo: v.tipo === 'NC' ? -1 : 1, tipo: v.tipo });
    }
    const cobrosIds: { id: string; clienteId: string; fecha: string; total: Decimal }[] = [];
    for (const c of h.cobros) {
      const clienteId = await clienteDe(c.razonSocial);
      const [x] = await tx
        .insert(cobros)
        .values({ sociedadId, clienteId, numero: c.numero, fecha: c.fecha, formaPago: 'Transferencia', cuenta: 'APPLYSYS', recibido: s2(c.recibido), retIva: s2(c.retIva), retGanancias: s2(c.retGanancias), retSuss: s2(c.retSuss), retIibb: s2(c.retIibb), observaciones: 'Copiado de APPLYSYS', historico: true })
        .returning({ id: cobros.id });
      cobrosIds.push({ id: x.id, clienteId, fecha: c.fecha, total: c.total });
    }
    let aplicacionesCobros = 0;
    for (const clienteId of new Set(compsIds.map((c) => c.clienteId))) {
      const docs = compsIds.filter((c) => c.clienteId === clienteId);
      const cbs = cobrosIds.filter((c) => c.clienteId === clienteId);
      const ap = aplicarPorAntiguedad(docs, cbs);
      for (const a of ap) await tx.insert(cobrosAplicaciones).values({ cobroId: cbs[a.pago].id, comprobanteId: docs[a.documento].id, importe: s2(a.importe) });
      aplicacionesCobros += ap.length;
      // Las notas de crédito y débito quedan vinculadas a la factura anterior del cliente
      for (const d of docs.filter((x) => x.tipo !== 'FC')) {
        const fc = [...docs].reverse().find((x) => x.tipo === 'FC' && x.fecha <= d.fecha);
        if (fc) await tx.update(comprobantes).set({ aplicaA: fc.id }).where(eq(comprobantes.id, d.id));
      }
    }
    // Cada factura queda asignada a la cuota del plan de facturación del mismo cliente y mes, si la hay
    let cuotasAsignadas = 0;
    const cuotasCli = await tx.select({ id: cuotas.id, periodo: cuotas.periodo, clienteId: servicios.clienteId }).from(cuotas).innerJoin(servicios, eq(servicios.id, cuotas.servicioId)).where(and(eq(cuotas.activo, true), sql`${cuotas.periodo} >= '2026-01-01'`, sql`${cuotas.periodo} < '2027-01-01'`));
    const yaAsignadas = new Set((await tx.select({ c: cuotasComprobantes.cuotaId }).from(cuotasComprobantes)).map((x) => x.c));
    for (const f of compsIds.filter((x) => x.tipo === 'FC' && x.fecha >= '2026-01-02')) {
      const libre = cuotasCli.find((q) => q.clienteId === f.clienteId && q.periodo.slice(0, 7) === f.fecha.slice(0, 7) && !yaAsignadas.has(q.id));
      if (!libre) continue;
      yaAsignadas.add(libre.id);
      await tx.insert(cuotasComprobantes).values({ cuotaId: libre.id, comprobanteId: f.id });
      cuotasAsignadas++;
    }

    // ── Compras ──
    let saldoInicialProv = (op.saldosIniciales?.proveedores ?? []).filter((x) => x.importe !== 0);
    if (op.aPagarHoy) {
      // Saldo inicial = lo que APPLYSYS muestra a pagar hoy − lo que se movió en 2026
      const mov = new Map<string, Decimal>();
      const sumar = (razon: string, v: Decimal) => mov.set(normal(razon), (mov.get(normal(razon)) ?? new Decimal(0)).plus(v));
      for (const c of h.compras) sumar(c.razonSocial, c.tipo === 'NC' ? c.total.neg() : c.total);
      for (const p of h.pagos) sumar(p.razonSocial, p.total.neg());
      const hoy = new Map<string, { razon: string; v: Decimal }>();
      for (const x of op.aPagarHoy) {
        const k = normal(x.razonSocial);
        hoy.set(k, { razon: hoy.get(k)?.razon ?? x.razonSocial, v: (hoy.get(k)?.v ?? new Decimal(0)).plus(x.importe) });
      }
      const razones = new Map<string, string>();
      for (const c of [...h.compras, ...h.pagos]) razones.set(normal(c.razonSocial), c.razonSocial || 'Sin proveedor (APPLYSYS)');
      for (const [k, x] of hoy) if (!razones.has(k)) razones.set(k, x.razon);
      saldoInicialProv = [...razones]
        .map(([k, razonSocial]) => ({ razonSocial, importe: (hoy.get(k)?.v ?? new Decimal(0)).minus(mov.get(k) ?? 0).toDecimalPlaces(2).toNumber() }))
        .filter((x) => x.importe !== 0);
    }
    const compras = [
      ...saldoInicialProv.map((x) => ({ fecha: '2026-01-01', razonSocial: x.razonSocial, tipo: (x.importe > 0 ? 'FC' : 'NC') as 'FC' | 'NC', letra: null, numero: 'SALDO-2025', neto: new Decimal(0), iva: new Decimal(0), percepcionIva: new Decimal(0), percepcionIibb: new Decimal(0), noGravado: new Decimal(Math.abs(x.importe)), total: new Decimal(Math.abs(x.importe)), gastos: [] as { cuentaCodigo: string; importe: Decimal }[], detalle: 'Saldo al 31/12/2025 (APPLYSYS)' })),
      ...h.compras,
    ];
    const fcsIds: { id: string; proveedorId: string; fecha: string; total: Decimal; signo: 1 | -1 }[] = [];
    const gastoFrecuente = new Map<string, Map<string, number>>();
    for (const c of compras) {
      const proveedorId = await proveedorDe(c.razonSocial);
      const principal = [...c.gastos].sort((a, b) => b.importe.comparedTo(a.importe))[0];
      const [f] = await tx
        .insert(facturasCompra)
        .values({
          sociedadId,
          proveedorId,
          tipo: c.tipo,
          letra: c.letra,
          numero: unico(`${proveedorId}|${c.tipo}${c.letra}`, c.numero),
          fecha: c.fecha,
          vencimiento: c.fecha,
          moneda: 'ARS',
          tipoCambio: '1',
          neto: s2(c.neto),
          iva: s2(c.iva),
          percepcionIva: s2(c.percepcionIva),
          percepcionIibb: s2(c.percepcionIibb),
          noGravado: s2(c.noGravado),
          total: s2(c.total),
          totalLocal: s2(c.total),
          cuentaGastoId: principal ? plan.get(principal.cuentaCodigo)?.id ?? null : null,
          detalle: c.detalle,
          historico: true,
        })
        .returning({ id: facturasCompra.id });
      const ls = c.gastos.filter((g) => plan.get(g.cuentaCodigo));
      if (ls.length) await tx.insert(facturasCompraLineas).values(ls.map((g, i) => ({ facturaId: f.id, orden: i + 1, cuentaId: plan.get(g.cuentaCodigo)!.id, tipoIva: c.iva.gt(0) ? 'gravado' : 'no_gravado', alicuota: '0', importe: s2(g.importe), iva: '0' })));
      if (principal) {
        const m = gastoFrecuente.get(proveedorId) ?? new Map<string, number>();
        m.set(principal.cuentaCodigo, (m.get(principal.cuentaCodigo) ?? 0) + 1);
        gastoFrecuente.set(proveedorId, m);
      }
      fcsIds.push({ id: f.id, proveedorId, fecha: c.fecha, total: c.total, signo: c.tipo === 'NC' ? -1 : 1 });
    }
    // La cuenta de gasto que se propone para cada proveedor pasa a ser la que más usó en APPLYSYS
    for (const [proveedorId, m] of gastoFrecuente) {
      const codigo = [...m].sort((a, b) => b[1] - a[1])[0][0];
      if (plan.get(codigo)) await tx.update(proveedores).set({ cuentaGastoId: plan.get(codigo)!.id }).where(eq(proveedores.id, proveedorId));
    }
    const pagosIds: { id: string; proveedorId: string; fecha: string; total: Decimal }[] = [];
    // La cuenta contable de cada banco o caja de la app, para saber de cuál salió cada pago de APPLYSYS
    const tesoreriaDe = new Map<string, string>();
    for (const t of await tx.select().from(cuentasTesoreria).where(eq(cuentasTesoreria.sociedadId, sociedadId))) if (t.cuentaContableId && !tesoreriaDe.has(t.cuentaContableId)) tesoreriaDe.set(t.cuentaContableId, t.id);
    let mediosCopiados = 0;
    for (const p of h.pagos) {
      const proveedorId = await proveedorDe(p.razonSocial);
      const medios = p.medios.map((m) => ({ ...m, tesoreria: plan.get(m.cuentaCodigo) ? tesoreriaDe.get(plan.get(m.cuentaCodigo)!.id) : undefined })).filter((m) => m.tesoreria);
      const [x] = await tx
        .insert(pagos)
        .values({ sociedadId, proveedorId, numero: p.numero, fecha: p.fecha, pagado: s2(p.pagado), retGanancias: s2(p.retenciones), cuentaTesoreriaId: medios[0]?.tesoreria ?? null, observaciones: 'Copiado de APPLYSYS', historico: true })
        .returning({ id: pagos.id });
      for (const m of medios) await tx.insert(pagosMedios).values({ pagoId: x.id, forma: m.forma, cuentaTesoreriaId: m.tesoreria!, importe: s2(m.importe), acreditacion: p.fecha, comentario: 'Copiado de APPLYSYS' });
      mediosCopiados += medios.length;
      pagosIds.push({ id: x.id, proveedorId, fecha: p.fecha, total: p.total });
    }
    let aplicacionesPagos = 0;
    for (const proveedorId of new Set(fcsIds.map((c) => c.proveedorId))) {
      const docs = fcsIds.filter((c) => c.proveedorId === proveedorId);
      const pgs = pagosIds.filter((c) => c.proveedorId === proveedorId);
      const ap = aplicarPorAntiguedad(docs, pgs);
      for (const a of ap) await tx.insert(pagosAplicaciones).values({ pagoId: pgs[a.pago].id, facturaCompraId: docs[a.documento].id, importe: s2(a.importe) });
      aplicacionesPagos += ap.length;
    }

    const suma = (xs: { importe: number }[]) => xs.reduce((a, x) => a.plus(x.importe), new Decimal(0));
    return {
      ventas: ventas.length,
      cobros: h.cobros.length,
      compras: compras.length,
      pagos: h.pagos.length,
      aplicacionesCobros,
      aplicacionesPagos,
      mediosCopiados,
      cuotasAsignadas,
      clientesCreados,
      proveedoresCreados: proveedoresCreados.length,
      saldoInicialClientesSinAsignar: h.aperturaDeudores.minus(suma(saldoInicialClientes)).toFixed(2),
      saldoInicialProveedoresSinAsignar: h.aperturaProveedores.minus(suma(saldoInicialProv)).toFixed(2),
    };
  }
}
