import { BadRequestException, Injectable } from '@nestjs/common';
import { cobranzaProyectada, estadoCuota, facturasConSaldo, type FacturaConSaldo, pendienteEnMoneda, PRIORIDAD_CUOTA, sumarDias, totalCancelado } from '@octupus/dominio';
import Decimal from 'decimal.js';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { DbService, type Tx } from '../../comun/db.service';
import { clientes, cobros, cobrosAplicaciones, comprobantes, cuotas, cuotasComprobantes, servicios, sociedades } from '../../db/esquema';

export const hoyArgentina = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
/** Número con formato argentino: 1.234,56 */
const fmt = (v: string | number, dec = 2) => Number(v).toLocaleString('es-AR', { minimumFractionDigits: dec > 2 ? 0 : dec, maximumFractionDigits: dec });
const normalizar = (s: string) => s.replace(/\s+/g, ' ').trim();

export interface FilaGantt {
  pais: string;
  cliente: string;
  servicio?: string | null;
  periodo: string;
  neto?: number | null;
  iva?: number | null;
  total?: number | null;
}

/** Cálculos de facturación y cobranzas sobre los datos de una sociedad (o de todas). */
@Injectable()
export class VentasService {
  constructor(private readonly dbs: DbService) {}

  /** Todo lo que necesitan el tablero, la cuenta corriente y la cobranza proyectada. */
  async foto(sociedadId: string | undefined, hoy = hoyArgentina()) {
    const db = this.dbs.db;
    const porSoc = <T extends { sociedadId: unknown }>(t: T): SQL | undefined => (sociedadId ? eq(t.sociedadId as never, sociedadId) : undefined);
    const [socs, cls] = await Promise.all([db.select().from(sociedades), db.select().from(clientes).where(porSoc(clientes))]);
    const idsCli = cls.map((c) => c.id);
    if (!idsCli.length) return { hoy, sociedades: socs, clientes: [], servicios: [], cuotas: [], facturas: [], comprobantes: [], cobros: [], aplicaciones: [], asignaciones: [] };
    const [svs, comps, cobs] = await Promise.all([
      db.select().from(servicios).where(inArray(servicios.clienteId, idsCli)),
      db.select().from(comprobantes).where(inArray(comprobantes.clienteId, idsCli)),
      db.select().from(cobros).where(inArray(cobros.clienteId, idsCli)),
    ]);
    const idsSv = svs.map((s) => s.id);
    const [qs, apls, asig] = await Promise.all([
      idsSv.length ? db.select().from(cuotas).where(and(inArray(cuotas.servicioId, idsSv), eq(cuotas.activo, true))) : [],
      cobs.length ? db.select().from(cobrosAplicaciones).where(inArray(cobrosAplicaciones.cobroId, cobs.map((c) => c.id))) : [],
      comps.length ? db.select().from(cuotasComprobantes).where(inArray(cuotasComprobantes.comprobanteId, comps.map((c) => c.id))) : [],
    ]);
    const cobroVivo = new Map(cobs.map((c) => [c.id, c]));
    const aplicacionesVivas = apls.filter((a) => !cobroVivo.get(a.cobroId)?.anulado).map((a) => ({ comprobanteId: a.comprobanteId, importe: a.importe, fecha: cobroVivo.get(a.cobroId)!.fecha }));
    const facturas = facturasConSaldo(comps.map((c) => ({ ...c, tipo: c.tipo as 'FC' | 'NC' | 'ND', totalMoneda: c.total })), aplicacionesVivas, hoy);
    const facturaDe = new Map(facturas.map((f) => [f.factura.id, f]));
    const cliDe = new Map(cls.map((c) => [c.id, c]));
    const svDe = new Map(svs.map((s) => [s.id, s]));
    const socDe = new Map(socs.map((s) => [s.id, s]));

    const filasCuotas = qs.map((q) => {
      const sv = svDe.get(q.servicioId)!;
      const cli = cliDe.get(sv.clienteId)!;
      const fs = asig.filter((a) => a.cuotaId === q.id).map((a) => facturaDe.get(a.comprobanteId)).filter((f): f is FacturaConSaldo => !!f);
      return {
        id: q.id,
        clienteId: cli.id,
        cliente: cli.nombre,
        pais: socDe.get(cli.sociedadId)?.pais ?? '',
        servicioId: sv.id,
        servicio: sv.descripcion,
        periodo: q.periodo,
        moneda: q.moneda,
        neto: q.neto,
        iva: q.iva,
        total: q.total,
        facturas: fs.map((f) => ({ id: f.factura.id, numero: (f.factura as unknown as { numero: string }).numero, estado: f.estado, saldo: f.saldo.toFixed(2) })),
        estado: estadoCuota({ periodo: q.periodo, total: q.total }, fs, hoy),
      };
    });
    return { hoy, sociedades: socs, clientes: cls, servicios: svs, cuotas: filasCuotas, facturas, comprobantes: comps, cobros: cobs, aplicaciones: apls, asignaciones: asig };
  }

  async tablero(sociedadId: string | undefined) {
    const f = await this.foto(sociedadId);
    const resumen = Object.fromEntries(PRIORIDAD_CUOTA.map((e) => [e, { cantidad: 0, total: 0 }]));
    for (const q of f.cuotas) {
      resumen[q.estado].cantidad++;
      resumen[q.estado].total += Number(q.total ?? 0);
    }
    const vivas = f.facturas.filter((x) => x.estado !== 'anulada');
    const avisos: string[] = [];
    // Los avisos son para lo que se carga en la app: las facturas copiadas de APPLYSYS ya se gestionaron allá (sus
    // notas y cobros históricos no siempre quedaron asociados a la misma factura) y no van al plan de cuotas.
    const propias = vivas.filter((x) => !(x.factura as { historico?: boolean }).historico);
    const faltaNd = propias.filter((x) => x.estado === 'falta_nd').length;
    if (faltaNd) avisos.push(faltaNd === 1 ? 'Una factura cobrada tiene diferencia de cambio a favor: falta emitir la nota de débito.' : `${faltaNd} facturas cobradas tienen diferencia de cambio a favor: falta emitir la nota de débito.`);
    const parcial = propias.filter((x) => x.estado === 'saldo_pendiente').length;
    if (parcial) avisos.push(parcial === 1 ? 'Una factura tiene un cobro parcial o le falta una nota de crédito.' : `${parcial} facturas tienen un cobro parcial o les falta una nota de crédito.`);
    const asignadas = new Set(f.asignaciones.map((a) => a.comprobanteId));
    const sinCuota = propias.filter((x) => !asignadas.has(x.factura.id)).length;
    if (sinCuota) avisos.push(sinCuota === 1 ? 'Una factura no está asignada a ninguna cuota del plan.' : `${sinCuota} facturas no están asignadas a ninguna cuota del plan.`);
    return {
      hoy: f.hoy,
      cuotas: f.cuotas,
      resumen,
      avisos,
      indicadores: {
        facturadoLocal: vivas.reduce((a, x) => a + x.totalAjustado.toNumber(), 0),
        cobradoLocal: vivas.reduce((a, x) => a + x.cobrado.toNumber(), 0),
        saldoLocal: vivas.reduce((a, x) => a + Math.max(0, x.saldo.toNumber()), 0),
        vencidoLocal: vivas.filter((x) => x.estado === 'vencida').reduce((a, x) => a + x.saldo.toNumber(), 0),
      },
    };
  }

  async comprobantes(sociedadId: string | undefined) {
    const f = await this.foto(sociedadId);
    const fDe = new Map(f.facturas.map((x) => [x.factura.id, x]));
    const cli = new Map(f.clientes.map((c) => [c.id, c.nombre]));
    const cuotasDe = (id: string) => f.asignaciones.filter((a) => a.comprobanteId === id).map((a) => a.cuotaId);
    return f.comprobantes
      .map((c) => {
        const g = c.tipo === 'FC' ? fDe.get(c.id) : undefined;
        return { ...c, cliente: cli.get(c.clienteId) ?? '', saldo: g?.saldo.toFixed(2) ?? null, estado: g?.estado ?? (c.anulado ? 'anulada' : null), fechaCobro: g?.fechaCobro ?? null, cuotas: cuotasDe(c.id) };
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.numero.localeCompare(a.numero));
  }

  async cuentaCorriente(clienteId: string) {
    const [cli] = await this.dbs.db.select().from(clientes).where(eq(clientes.id, clienteId));
    if (!cli) throw new BadRequestException('Cliente inexistente');
    const f = await this.foto(cli.sociedadId);
    const movs: { fecha: string; tipo: string; referencia: string; detalle: string; debe: number; haber: number; id: string }[] = [];
    for (const c of f.comprobantes.filter((x) => x.clienteId === clienteId && !x.anulado)) {
      const imp = Number(c.totalLocal);
      const nombre = { FC: 'Factura', NC: 'Nota de crédito', ND: 'Nota de débito' }[c.tipo as 'FC'];
      movs.push({ id: c.id, fecha: c.fecha, tipo: nombre, referencia: `${c.letra ?? ''} ${c.numero}`.trim(), detalle: Number(c.tipoCambio) !== 1 ? `${c.moneda} ${fmt(c.total)} × ${fmt(c.tipoCambio, 4)}` : (c.detalle ?? ''), debe: c.tipo === 'NC' ? 0 : imp, haber: c.tipo === 'NC' ? imp : 0 });
    }
    for (const c of f.cobros.filter((x) => x.clienteId === clienteId && !x.anulado)) {
      const ret = totalCancelado(0, { iva: c.retIva, ganancias: c.retGanancias, suss: c.retSuss, iibb: c.retIibb }).toNumber();
      movs.push({ id: c.id, fecha: c.fecha, tipo: 'Cobro', referencia: c.numero ?? '', detalle: ret ? `${c.formaPago}; retenciones ${fmt(ret)}` : c.formaPago, debe: 0, haber: Number(c.recibido) + ret });
    }
    movs.sort((a, b) => a.fecha.localeCompare(b.fecha) || b.debe - a.debe);
    let saldo = 0;
    const filas = movs.map((m) => ({ ...m, saldo: (saldo = Math.round((saldo + m.debe - m.haber) * 100) / 100) }));
    return { cliente: cli, movimientos: filas, saldo, facturasAbiertas: f.facturas.filter((x) => x.factura && f.comprobantes.find((c) => c.id === x.factura.id)?.clienteId === clienteId && ['a_cobrar', 'vencida', 'saldo_pendiente', 'falta_nd'].includes(x.estado)).map((x) => ({ id: x.factura.id, numero: f.comprobantes.find((c) => c.id === x.factura.id)!.numero, fecha: x.factura.fecha, vencimiento: x.factura.vencimiento, saldo: x.saldo.toFixed(2), estado: x.estado, moneda: x.factura.moneda, pendienteMoneda: pendienteEnMoneda(x).toFixed(2) })) };
  }

  async proyectada(sociedadId: string | undefined) {
    const f = await this.foto(sociedadId);
    const cli = new Map(f.clientes.map((c) => [c.id, c]));
    const compCli = new Map(f.comprobantes.map((c) => [c.id, c.clienteId]));
    const items = cobranzaProyectada(
      f.facturas.map((x) => ({ ...x, clienteId: compCli.get(x.factura.id)!, plazoDias: cli.get(compCli.get(x.factura.id)!)?.plazoPagoDias ?? 30 })),
      f.cuotas.filter((q) => q.estado === 'a_facturar' || q.estado === 'futura').map((q) => ({ id: q.id, clienteId: q.clienteId, periodo: q.periodo, moneda: q.moneda, total: q.total ?? 0, plazoDias: cli.get(q.clienteId)?.plazoPagoDias ?? 30 })),
      f.hoy,
    );
    const numDe = new Map(f.comprobantes.map((c) => [c.id, c.numero]));
    const cuotaDe = new Map(f.cuotas.map((q) => [q.id, q]));
    return items.map((i) => ({ ...i, importe: i.importe.toFixed(2), cliente: cli.get(i.clienteId)?.nombre ?? '', descripcion: i.origen === 'factura' ? `Factura ${numDe.get(i.referencia)}` : `${cuotaDe.get(i.referencia)?.servicio} (${cuotaDe.get(i.referencia)?.periodo.slice(0, 7)}, sin facturar)` }));
  }

  /** Retenciones sufridas por mes: lo que necesita el estudio contable para las DDJJ. */
  async retenciones(sociedadId: string | undefined, desde: string, hasta: string) {
    const f = await this.foto(sociedadId);
    const cli = new Map(f.clientes.map((c) => [c.id, c]));
    return f.cobros
      .filter((c) => !c.anulado && c.fecha >= desde && c.fecha <= hasta)
      .sort((a, b) => a.fecha.localeCompare(b.fecha))
      .map((c) => ({ id: c.id, fecha: c.fecha, numero: c.numero, cliente: cli.get(c.clienteId)?.nombre ?? '', cuit: cli.get(c.clienteId)?.identificacionFiscal ?? '', recibido: c.recibido, iva: c.retIva, ganancias: c.retGanancias, suss: c.retSuss, iibb: c.retIibb }));
  }

  /** Carga el Gantt de contratos: crea clientes y servicios que falten y actualiza los montos de cada cuota. */
  async importarGantt(tx: Tx, filas: FilaGantt[], moneda: string) {
    const socs = await tx.select().from(sociedades).where(eq(sociedades.activa, true));
    const resultado = { clientesNuevos: 0, serviciosNuevos: 0, cuotasNuevas: 0, cuotasActualizadas: 0, sinSociedad: [] as string[] };
    const cacheCli = new Map<string, string>();
    const cacheSv = new Map<string, string>();
    const usadasPorClave = new Map<string, Set<string>>();
    for (const fila of filas) {
      const soc = socs.find((s) => s.pais === fila.pais.toUpperCase());
      if (!soc) {
        if (!resultado.sinSociedad.includes(fila.pais)) resultado.sinSociedad.push(fila.pais);
        continue;
      }
      const nombre = normalizar(fila.cliente);
      const kc = `${soc.id}|${nombre.toLowerCase()}`;
      let clienteId = cacheCli.get(kc);
      if (!clienteId) {
        const existentes = await tx.select().from(clientes).where(eq(clientes.sociedadId, soc.id));
        clienteId = existentes.find((c) => normalizar(c.nombre).toLowerCase() === nombre.toLowerCase())?.id;
        if (!clienteId) {
          [{ id: clienteId }] = await tx.insert(clientes).values({ sociedadId: soc.id, nombre, monedaFacturacion: moneda }).returning({ id: clientes.id });
          resultado.clientesNuevos++;
        }
        cacheCli.set(kc, clienteId);
      }
      const desc = normalizar(fila.servicio || 'General');
      const ks = `${clienteId}|${desc.toLowerCase()}`;
      let servicioId = cacheSv.get(ks);
      if (!servicioId) {
        const existentes = await tx.select().from(servicios).where(eq(servicios.clienteId, clienteId));
        servicioId = existentes.find((s) => normalizar(s.descripcion).toLowerCase() === desc.toLowerCase())?.id;
        if (!servicioId) {
          [{ id: servicioId }] = await tx.insert(servicios).values({ clienteId, descripcion: desc }).returning({ id: servicios.id });
          resultado.serviciosNuevos++;
        }
        cacheSv.set(ks, servicioId);
      }
      const periodo = `${fila.periodo.slice(0, 7)}-01`;
      const num = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? null : new Decimal(v).toFixed(2));
      const total = num(fila.total ?? (fila.neto != null ? fila.neto + (fila.iva ?? 0) : null));
      const valores = { neto: num(fila.neto ?? fila.total), iva: num(fila.iva ?? 0), total, moneda, activo: true };
      // Un servicio puede tener varias cuotas en el mes: se empareja primero con la de igual monto y después con la que quede libre.
      const usadas = (usadasPorClave.get(`${servicioId}|${periodo}`) ?? new Set<string>());
      usadasPorClave.set(`${servicioId}|${periodo}`, usadas);
      const libres = (await tx.select().from(cuotas).where(and(eq(cuotas.servicioId, servicioId), eq(cuotas.periodo, periodo))).orderBy(asc(cuotas.creadoEl), asc(cuotas.id))).filter((q) => !usadas.has(q.id));
      const existe = libres.find((q) => q.total === total) ?? libres[0];
      if (existe) usadas.add(existe.id);
      if (existe) {
        if (existe.total !== total || existe.neto !== valores.neto || !existe.activo) {
          await tx.update(cuotas).set(valores).where(eq(cuotas.id, existe.id));
          resultado.cuotasActualizadas++;
        }
      } else {
        const [nueva] = await tx.insert(cuotas).values({ servicioId, periodo, ...valores }).returning({ id: cuotas.id });
        usadas.add(nueva.id);
        resultado.cuotasNuevas++;
      }
    }
    return resultado;
  }

  /** Valida un cobro: las aplicaciones son de ese cliente y no superan lo que cancela el recibo. */
  async validarCobro(tx: Tx, clienteId: string, total: Decimal, aplicaciones: { comprobanteId: string; importe: number }[]) {
    if (!aplicaciones.length) return;
    const comps = await tx.select().from(comprobantes).where(inArray(comprobantes.id, aplicaciones.map((a) => a.comprobanteId)));
    if (comps.length !== new Set(aplicaciones.map((a) => a.comprobanteId)).size || comps.some((c) => c.clienteId !== clienteId || c.anulado || c.tipo === 'NC'))
      throw new BadRequestException('Cada aplicación tiene que ser a una factura o nota de débito vigente del mismo cliente');
    const aplicado = aplicaciones.reduce((a, x) => a.plus(x.importe), new Decimal(0));
    if (aplicado.minus(total).gt(0.01)) throw new BadRequestException(`Se aplican ${aplicado.toFixed(2)} pero el cobro cancela ${total.toFixed(2)} (recibido + retenciones)`);
  }

  vencimientoPorDefecto(fecha: string, plazo: number) {
    return sumarDias(fecha, plazo);
  }
}
