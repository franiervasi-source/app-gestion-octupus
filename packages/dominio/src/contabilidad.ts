import Decimal from 'decimal.js';
import { gastoPorCuenta } from './facturas-compra';

/**
 * Contabilidad por partida doble. Los asientos de ventas y cobros se arman solos
 * a partir de los comprobantes; los manuales los carga el usuario o el estudio contable.
 * Importes en la moneda funcional de la sociedad.
 */

export interface LineaAsiento {
  cuentaId: string;
  debe: Decimal.Value;
  haber: Decimal.Value;
  detalle?: string | null;
}

/** Devuelve los errores del asiento; vacío = válido. */
export function validarAsiento(lineas: LineaAsiento[]): string[] {
  const errores: string[] = [];
  if (lineas.length < 2) errores.push('Un asiento tiene al menos dos líneas');
  lineas.forEach((l, i) => {
    const d = new Decimal(l.debe || 0);
    const h = new Decimal(l.haber || 0);
    if (d.lt(0) || h.lt(0)) errores.push(`Línea ${i + 1}: los importes no pueden ser negativos`);
    if (d.gt(0) && h.gt(0)) errores.push(`Línea ${i + 1}: va al debe o al haber, no a los dos`);
    if (d.isZero() && h.isZero()) errores.push(`Línea ${i + 1}: falta el importe`);
    if (d.decimalPlaces() > 2 || h.decimalPlaces() > 2) errores.push(`Línea ${i + 1}: hasta dos decimales`);
  });
  const { debe, haber } = totales(lineas);
  if (!debe.eq(haber)) errores.push(`El debe (${debe.toFixed(2)}) no es igual al haber (${haber.toFixed(2)})`);
  return errores;
}

export function totales(lineas: LineaAsiento[]) {
  return lineas.reduce((a, l) => ({ debe: a.debe.plus(l.debe || 0), haber: a.haber.plus(l.haber || 0) }), { debe: new Decimal(0), haber: new Decimal(0) });
}

/** Contraasiento: mismas cuentas con debe y haber invertidos (para anular sin borrar). */
export function contraasiento(lineas: LineaAsiento[]): LineaAsiento[] {
  return lineas.map((l) => ({ ...l, debe: l.haber, haber: l.debe }));
}

/** Claves de las cuentas que usan los asientos automáticos. Se configuran por sociedad. */
export const CUENTAS_AUTOMATICAS = {
  deudores_ventas: 'Deudores por ventas',
  ventas: 'Ventas de servicios',
  ventas_exterior: 'Ventas de servicios al exterior',
  iva_debito: 'IVA débito fiscal',
  dif_cambio_positiva: 'Diferencias de cambio positivas',
  banco: 'Banco (cobros sin cuenta indicada)',
  ret_iva: 'Retenciones de IVA sufridas',
  ret_ganancias: 'Retenciones de Ganancias sufridas',
  ret_suss: 'Retenciones de SUSS sufridas',
  ret_iibb: 'Retenciones de IIBB sufridas',
  proveedores: 'Proveedores',
  iva_credito: 'IVA crédito fiscal',
  percepcion_iva: 'Percepciones de IVA sufridas',
  percepcion_iibb: 'Percepciones de IIBB sufridas',
  retenciones_a_depositar: 'Retenciones practicadas a depositar (SICORE)',
  valores_a_depositar: 'Valores a depositar (cheques de terceros recibidos)',
} as const;
export type ClaveCuenta = keyof typeof CUENTAS_AUTOMATICAS;
export type MapaCuentas = Record<ClaveCuenta, string>;
export const CLAVES_VENTAS: ClaveCuenta[] = ['deudores_ventas', 'ventas', 'ventas_exterior', 'iva_debito', 'dif_cambio_positiva', 'banco', 'ret_iva', 'ret_ganancias', 'ret_suss', 'ret_iibb'];
export const CLAVES_COMPRAS: ClaveCuenta[] = ['proveedores', 'iva_credito', 'percepcion_iva', 'percepcion_iibb', 'retenciones_a_depositar', 'banco'];

const local = (v: Decimal.Value, tc: Decimal.Value) => new Decimal(v).times(tc).toDecimalPlaces(2);

/**
 * Asiento de una factura, nota de débito o nota de crédito emitida.
 * FC: Deudores (D) a Ventas + IVA débito (H). Letra E = exportación (sin IVA).
 * ND: Deudores (D) a Diferencias de cambio + IVA débito (H) — en la práctica las ND son por diferencia de cambio.
 * NC: inverso de una factura (descuenta ventas).
 * El total en pesos es el del comprobante; el redondeo se absorbe en la cuenta de ventas.
 */
export function asientoDeComprobante(c: { tipo: 'FC' | 'NC' | 'ND'; letra: string | null; tipoCambio: Decimal.Value; neto: Decimal.Value; iva: Decimal.Value; totalLocal: Decimal.Value; numero: string; cliente: string }, m: MapaCuentas): LineaAsiento[] {
  const total = new Decimal(c.totalLocal);
  const iva = local(c.iva, c.tipoCambio);
  const neto = total.minus(iva);
  const cuentaNeto = c.tipo === 'ND' ? m.dif_cambio_positiva : c.letra === 'E' ? m.ventas_exterior : m.ventas;
  const det = `${c.tipo} ${c.letra ?? ''} ${c.numero} ${c.cliente}`.replace(/\s+/g, ' ');
  const lineas: LineaAsiento[] = [
    { cuentaId: m.deudores_ventas, debe: total.toFixed(2), haber: '0', detalle: det },
    { cuentaId: cuentaNeto, debe: '0', haber: neto.toFixed(2), detalle: det },
  ];
  if (iva.gt(0)) lineas.push({ cuentaId: m.iva_debito, debe: '0', haber: iva.toFixed(2), detalle: det });
  return c.tipo === 'NC' ? contraasiento(lineas) : lineas;
}

/** Asiento de un cobro: Banco + retenciones (D) a Deudores por ventas (H). */
/**
 * Cobro: lo que entró (cada forma de cobro a su cuenta; sin formas, lo recibido al banco) + cada retención sufrida (D)
 * a Deudores por ventas (H). Los cheques de terceros van a Valores a depositar, como en APPLYSYS.
 */
export function asientoDeCobro(
  c: { recibido: Decimal.Value; retIva: Decimal.Value; retGanancias: Decimal.Value; retSuss: Decimal.Value; retIibb: Decimal.Value; numero: string | null; cliente: string; cuentaBancoId?: string | null; medios?: { forma: string; cuentaId?: string | null; importe: Decimal.Value }[] },
  m: MapaCuentas,
): LineaAsiento[] {
  const det = `Cobro ${c.numero ?? ''} ${c.cliente}`.replace(/\s+/g, ' ').trim();
  const entradas: [string, Decimal.Value][] = c.medios?.length
    ? c.medios.map((x) => {
        const cuenta = x.forma === 'cheque_tercero' ? m.valores_a_depositar : x.cuentaId || m.banco;
        if (!cuenta) throw new Error('Falta indicar en Contabilidad › Configuración la cuenta de Valores a depositar para los cheques de terceros');
        return [cuenta, x.importe] as [string, Decimal.Value];
      })
    : [[c.cuentaBancoId || m.banco, c.recibido]];
  const debe: [string, Decimal.Value][] = [...entradas, [m.ret_iva, c.retIva], [m.ret_ganancias, c.retGanancias], [m.ret_suss, c.retSuss], [m.ret_iibb, c.retIibb]];
  const lineas: LineaAsiento[] = debe.filter(([, v]) => new Decimal(v).gt(0)).map(([cuentaId, v]) => ({ cuentaId, debe: new Decimal(v).toFixed(2), haber: '0', detalle: det }));
  const total = lineas.reduce((a, l) => a.plus(l.debe), new Decimal(0));
  lineas.push({ cuentaId: m.deudores_ventas, debe: '0', haber: total.toFixed(2), detalle: det });
  return lineas;
}

export type TipoCuenta = 'activo' | 'pasivo' | 'patrimonio' | 'ingreso' | 'egreso';

/** Saldo con el signo natural de la cuenta: deudor para activo y egresos, acreedor para el resto. */
export function saldoNatural(tipo: TipoCuenta, debe: Decimal.Value, haber: Decimal.Value): Decimal {
  const d = new Decimal(debe).minus(haber);
  return tipo === 'activo' || tipo === 'egreso' ? d : d.neg();
}

export interface FilaSumasYSaldos {
  cuentaId: string;
  debe: Decimal;
  haber: Decimal;
  saldoDeudor: Decimal;
  saldoAcreedor: Decimal;
}

/** Balance de sumas y saldos: por cuenta, total al debe, al haber y saldo. */
export function sumasYSaldos(lineas: { cuentaId: string; debe: Decimal.Value; haber: Decimal.Value }[]): FilaSumasYSaldos[] {
  const m = new Map<string, { debe: Decimal; haber: Decimal }>();
  for (const l of lineas) {
    const a = m.get(l.cuentaId) ?? { debe: new Decimal(0), haber: new Decimal(0) };
    m.set(l.cuentaId, { debe: a.debe.plus(l.debe), haber: a.haber.plus(l.haber) });
  }
  return [...m.entries()].map(([cuentaId, { debe, haber }]) => {
    const s = debe.minus(haber);
    return { cuentaId, debe, haber, saldoDeudor: s.gt(0) ? s : new Decimal(0), saldoAcreedor: s.lt(0) ? s.neg() : new Decimal(0) };
  });
}

/**
 * Asiento de una factura recibida: Gasto (neto + no gravado) + IVA crédito + percepciones (D) a Proveedores (H).
 * Una nota de crédito recibida es el inverso.
 */
export function asientoDeFacturaCompra(
  f: { tipo: 'FC' | 'NC' | 'ND'; tipoCambio: Decimal.Value; iva: Decimal.Value; percepcionIva: Decimal.Value; percepcionIibb: Decimal.Value; totalLocal: Decimal.Value; numero: string; proveedor: string; cuentaGastoId: string; lineas?: { cuentaId: string; importe: Decimal.Value }[] },
  m: Pick<MapaCuentas, 'proveedores' | 'iva_credito' | 'percepcion_iva' | 'percepcion_iibb'>,
): LineaAsiento[] {
  const det = `${f.tipo} ${f.numero} ${f.proveedor}`;
  const total = new Decimal(f.totalLocal);
  const iva = local(f.iva, f.tipoCambio);
  const pIva = local(f.percepcionIva, f.tipoCambio);
  const pIibb = local(f.percepcionIibb, f.tipoCambio);
  const gasto = total.minus(iva).minus(pIva).minus(pIibb);
  // Con líneas, el gasto va a la cuenta de cada una; sin líneas (facturas viejas), a la cuenta de gasto de la factura
  const lineas: LineaAsiento[] = f.lineas?.length
    ? gastoPorCuenta(f.lineas, gasto).map((g) => ({ cuentaId: g.cuentaId, debe: g.importe.toFixed(2), haber: '0', detalle: det }))
    : [{ cuentaId: f.cuentaGastoId, debe: gasto.toFixed(2), haber: '0', detalle: det }];
  if (iva.gt(0)) lineas.push({ cuentaId: m.iva_credito, debe: iva.toFixed(2), haber: '0', detalle: det });
  if (pIva.gt(0)) lineas.push({ cuentaId: m.percepcion_iva, debe: pIva.toFixed(2), haber: '0', detalle: det });
  if (pIibb.gt(0)) lineas.push({ cuentaId: m.percepcion_iibb, debe: pIibb.toFixed(2), haber: '0', detalle: det });
  lineas.push({ cuentaId: m.proveedores, debe: '0', haber: total.toFixed(2), detalle: det });
  return f.tipo === 'NC' ? contraasiento(lineas) : lineas;
}

/** Asiento de un pago a proveedor: Proveedores (D) a Banco + Retenciones practicadas a depositar (H). */
/**
 * Asiento de una orden de pago. Con `medios` (transferencias, cheques, efectivo) acredita cada cuenta
 * de tesorería por lo que salió de ella; sin medios, todo lo pagado sale de `cuentaBancoId` o del banco.
 */
export function asientoDePago(p: { pagado: Decimal.Value; retGanancias: Decimal.Value; retIva: Decimal.Value; retIibb: Decimal.Value; retSuss: Decimal.Value; numero: string | null; proveedor: string; cuentaBancoId?: string | null; medios?: { cuentaBancoId: string | null; importe: Decimal.Value }[] }, m: Pick<MapaCuentas, 'proveedores' | 'banco' | 'retenciones_a_depositar'>): LineaAsiento[] {
  const det = `Pago ${p.numero ?? ''} ${p.proveedor}`.replace(/\s+/g, ' ').trim();
  const ret = new Decimal(p.retGanancias).plus(p.retIva).plus(p.retIibb).plus(p.retSuss);
  const total = ret.plus(p.pagado);
  const lineas: LineaAsiento[] = [{ cuentaId: m.proveedores, debe: total.toFixed(2), haber: '0', detalle: det }];
  if (p.medios?.length) {
    const porCuenta = new Map<string, Decimal>();
    for (const x of p.medios) {
      const c = x.cuentaBancoId || m.banco;
      porCuenta.set(c, (porCuenta.get(c) ?? new Decimal(0)).plus(x.importe));
    }
    for (const [c, imp] of porCuenta) if (imp.gt(0)) lineas.push({ cuentaId: c, debe: '0', haber: imp.toFixed(2), detalle: det });
  } else if (new Decimal(p.pagado).gt(0)) lineas.push({ cuentaId: p.cuentaBancoId || m.banco, debe: '0', haber: new Decimal(p.pagado).toFixed(2), detalle: det });
  if (ret.gt(0)) lineas.push({ cuentaId: m.retenciones_a_depositar, debe: '0', haber: ret.toFixed(2), detalle: det });
  return lineas;
}

/**
 * Cierre y apertura del ejercicio como en APPLYSYS (opción B, decisión de Juan Ignacio del 21/12/2026): el asiento de
 * cierre cancela el saldo de todas las cuentas al 31/12 y el de apertura del 01/01 las vuelve a abrir con el mismo
 * saldo, incluidas las de resultado (no hay refundición contra Resultado del ejercicio). Los dos asientos suman cero
 * en el mayor: el saldo de cada cuenta sigue igual después del cambio de ejercicio.
 */
export function cierreYApertura(lineas: { cuentaId: string; debe: Decimal.Value; haber: Decimal.Value }[]): { cierre: LineaAsiento[]; apertura: LineaAsiento[] } {
  const cierre: LineaAsiento[] = [];
  const apertura: LineaAsiento[] = [];
  for (const f of sumasYSaldos(lineas)) {
    const s = f.debe.minus(f.haber).toDecimalPlaces(2);
    if (s.isZero()) continue;
    const deudor = s.gt(0);
    const v = s.abs().toFixed(2);
    apertura.push({ cuentaId: f.cuentaId, debe: deudor ? v : '0.00', haber: deudor ? '0.00' : v });
    cierre.push({ cuentaId: f.cuentaId, debe: deudor ? '0.00' : v, haber: deudor ? v : '0.00' });
  }
  return { cierre, apertura };
}
