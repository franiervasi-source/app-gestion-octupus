import Decimal from 'decimal.js';

/** Fondos comunes de inversión y cheques. */

export interface OperacionFondo {
  tipo: 'suscripcion' | 'rescate' | 'saldo_inicial';
  importe: Decimal.Value;
  cuotapartes: Decimal.Value;
}

/**
 * Tenencia de un fondo: cuotapartes, cuánto vale hoy y cuánto ganó.
 * Ganancia = valor actual + lo rescatado − lo suscripto.
 */
export function tenenciaFondo(ops: OperacionFondo[], valorCuotaparte: Decimal.Value | null) {
  let cuotapartes = new Decimal(0);
  let suscripto = new Decimal(0);
  let rescatado = new Decimal(0);
  for (const o of ops) {
    // La tenencia inicial (cuando se empieza a llevar el fondo) cuenta como lo invertido
    if (o.tipo === 'suscripcion' || o.tipo === 'saldo_inicial') {
      cuotapartes = cuotapartes.plus(o.cuotapartes);
      suscripto = suscripto.plus(o.importe);
    } else {
      cuotapartes = cuotapartes.minus(o.cuotapartes);
      rescatado = rescatado.plus(o.importe);
    }
  }
  const valor = valorCuotaparte === null ? null : cuotapartes.times(valorCuotaparte).toDecimalPlaces(2);
  const ganancia = valor === null ? null : valor.plus(rescatado).minus(suscripto);
  return {
    cuotapartes: cuotapartes.toDecimalPlaces(6),
    suscripto,
    rescatado,
    invertidoNeto: suscripto.minus(rescatado),
    valorActual: valor,
    ganancia,
    rendimiento: ganancia === null || suscripto.isZero() ? null : ganancia.div(suscripto),
  };
}

/** No se pueden rescatar más cuotapartes de las que hay. */
export function validarRescate(ops: OperacionFondo[], cuotapartes: Decimal.Value): string | null {
  const hay = tenenciaFondo(ops, null).cuotapartes;
  return new Decimal(cuotapartes).gt(hay) ? `Hay ${hay.toString()} cuotapartes; no se pueden rescatar ${new Decimal(cuotapartes).toString()}` : null;
}

export type TipoCheque = 'recibido' | 'emitido';
export type EstadoCheque = 'en_cartera' | 'depositado' | 'acreditado' | 'rechazado' | 'endosado' | 'emitido' | 'debitado' | 'anulado';
export type AccionCheque = 'depositar' | 'acreditar' | 'rechazar' | 'endosar' | 'debitar' | 'anular';

export const ESTADOS_CHEQUE: Record<EstadoCheque, string> = {
  en_cartera: 'En cartera',
  depositado: 'Depositado',
  acreditado: 'Acreditado',
  rechazado: 'Rechazado',
  endosado: 'Endosado',
  emitido: 'Emitido',
  debitado: 'Debitado',
  anulado: 'Anulado',
};

const TRANSICIONES: Record<TipoCheque, Partial<Record<EstadoCheque, Partial<Record<AccionCheque, EstadoCheque>>>>> = {
  recibido: {
    en_cartera: { depositar: 'depositado', endosar: 'endosado', rechazar: 'rechazado' },
    depositado: { acreditar: 'acreditado', rechazar: 'rechazado' },
    acreditado: { rechazar: 'rechazado' },
  },
  emitido: {
    emitido: { debitar: 'debitado', anular: 'anulado' },
  },
};

/** Estado al que pasa un cheque con una acción, o el motivo por el que no se puede. */
export function transicionCheque(tipo: TipoCheque, estado: EstadoCheque, accion: AccionCheque): { estado: EstadoCheque } | { error: string } {
  const nuevo = TRANSICIONES[tipo][estado]?.[accion];
  if (!nuevo) return { error: `Un cheque ${tipo} ${ESTADOS_CHEQUE[estado].toLowerCase()} no se puede ${accion}` };
  return { estado: nuevo };
}

/** Acciones posibles para mostrar en pantalla. */
export function accionesCheque(tipo: TipoCheque, estado: EstadoCheque): AccionCheque[] {
  return Object.keys(TRANSICIONES[tipo][estado] ?? {}) as AccionCheque[];
}

/**
 * Movimiento que genera una acción en la cuenta bancaria: el recibido entra al acreditarse,
 * el emitido sale al debitarse, y el rechazo de uno ya acreditado lo revierte.
 */
export function movimientoDeCheque(tipo: TipoCheque, estadoAnterior: EstadoCheque, accion: AccionCheque, importe: Decimal.Value): Decimal | null {
  const v = new Decimal(importe);
  if (tipo === 'recibido' && accion === 'acreditar') return v;
  if (tipo === 'recibido' && accion === 'rechazar' && estadoAnterior === 'acreditado') return v.neg();
  if (tipo === 'emitido' && accion === 'debitar') return v.neg();
  return null;
}
