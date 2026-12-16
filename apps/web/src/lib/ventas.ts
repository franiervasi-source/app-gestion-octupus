/** Tipos y utilidades del módulo de ventas en la interfaz. */
export type EstadoCuota = 'cobrada' | 'a_cobrar' | 'vencida' | 'a_facturar' | 'futura' | 'sin_monto';
export type EstadoFactura = 'anulada' | 'a_cobrar' | 'vencida' | 'saldada' | 'falta_nd' | 'saldo_pendiente';

export const ESTADO_CUOTA: Record<EstadoCuota, { texto: string; clase: string; punto: string }> = {
  vencida: { texto: 'Facturada y vencida', clase: 'bg-negativo-fondo text-negativo', punto: 'bg-negativo' },
  a_facturar: { texto: 'Pendiente de facturar', clase: 'bg-atencion-fondo text-atencion', punto: 'bg-atencion' },
  a_cobrar: { texto: 'Facturada, a cobrar', clase: 'bg-tinta-100 text-tinta', punto: 'bg-tinta' },
  futura: { texto: 'Por facturar', clase: 'bg-white text-texto-suave ring-1 ring-inset ring-linea', punto: 'bg-linea' },
  sin_monto: { texto: 'Sin monto', clase: 'bg-superficie text-texto-suave', punto: 'bg-superficie' },
  cobrada: { texto: 'Cobrada', clase: 'bg-positivo-fondo text-positivo', punto: 'bg-positivo' },
};
export const ORDEN_CUOTA: EstadoCuota[] = ['vencida', 'a_facturar', 'a_cobrar', 'futura', 'sin_monto', 'cobrada'];

export const ESTADO_FACTURA: Record<EstadoFactura, { texto: string; tono: 'neutro' | 'positivo' | 'negativo' | 'atencion' | 'tinta' }> = {
  anulada: { texto: 'Anulada', tono: 'neutro' },
  a_cobrar: { texto: 'A cobrar', tono: 'tinta' },
  vencida: { texto: 'Vencida', tono: 'negativo' },
  saldada: { texto: 'Cobrada', tono: 'positivo' },
  falta_nd: { texto: 'Falta ND por dif. de cambio', tono: 'atencion' },
  saldo_pendiente: { texto: 'Cobro parcial o falta NC', tono: 'atencion' },
};

export interface Cliente {
  id: string;
  sociedadId: string;
  nombre: string;
  razonSocial: string | null;
  identificacionFiscal: string | null;
  condicionIva: string | null;
  email: string | null;
  plazoPagoDias: number;
  monedaFacturacion: string;
  recibeFce: boolean;
  motivoSinFce: string | null;
  notas: string | null;
  activo: boolean;
}

export interface CuotaTablero {
  id: string;
  clienteId: string;
  cliente: string;
  pais: string;
  servicioId: string;
  servicio: string;
  periodo: string;
  moneda: string;
  neto: string | null;
  iva: string | null;
  total: string | null;
  facturas: { id: string; numero: string; estado: EstadoFactura; saldo: string }[];
  estado: EstadoCuota;
}

export interface Tablero {
  hoy: string;
  cuotas: CuotaTablero[];
  resumen: Record<EstadoCuota, { cantidad: number; total: number }>;
  avisos: string[];
  indicadores: { facturadoLocal: number; cobradoLocal: number; saldoLocal: number; vencidoLocal: number };
}

export interface Comprobante {
  id: string;
  sociedadId: string;
  clienteId: string;
  cliente: string;
  tipo: 'FC' | 'NC' | 'ND';
  letra: string | null;
  numero: string;
  fecha: string;
  vencimiento: string | null;
  moneda: string;
  tipoCambio: string;
  neto: string;
  iva: string;
  total: string;
  totalLocal: string;
  detalle: string | null;
  ordenCompra: string | null;
  aplicaA: string | null;
  fce: boolean;
  historico: boolean;
  anulado: boolean;
  saldo: string | null;
  estado: EstadoFactura | null;
  fechaCobro: string | null;
  cuotas: string[];
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2027-03-01" → "mar-27" */
export const etiquetaMes = (periodo: string) => `${MESES[Number(periodo.slice(5, 7)) - 1]}-${periodo.slice(2, 4)}`;

export interface FilaGantt {
  pais: string;
  cliente: string;
  servicio: string | null;
  periodo: string;
  neto: number | null;
  iva: number | null;
  total: number | null;
}

const normal = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
const COLUMNAS: Record<string, keyof FilaGantt> = { pais: 'pais', cliente: 'cliente', detallefc: 'servicio', detalle: 'servicio', servicio: 'servicio', periodofacturado: 'periodo', periodo: 'periodo', monto: 'neto', neto: 'neto', iva: 'iva', total: 'total' };

const aFecha = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10); // serie de Excel
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
};
const aNumero = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/**
 * Interpreta la hoja del Gantt de contratos: busca la fila de encabezados
 * (País, Cliente, Detalle Fc., Periodo facturado, Monto, IVA, Total) y lee las cuotas.
 */
export function leerGantt(filas: unknown[][]): FilaGantt[] {
  const h = filas.findIndex((f) => {
    const ks = f.map((c) => COLUMNAS[normal(c)]);
    return ks.includes('cliente') && ks.includes('periodo');
  });
  if (h < 0) return [];
  const idx: Partial<Record<keyof FilaGantt, number>> = {};
  filas[h].forEach((c, i) => {
    const k = COLUMNAS[normal(c)];
    if (k && idx[k] === undefined) idx[k] = i;
  });
  const g = (f: unknown[], k: keyof FilaGantt) => (idx[k] === undefined ? null : f[idx[k]!]);
  const out: FilaGantt[] = [];
  for (const f of filas.slice(h + 1)) {
    const cliente = String(g(f, 'cliente') ?? '').trim();
    const periodo = aFecha(g(f, 'periodo'));
    if (!cliente || !periodo) continue;
    const servicio = String(g(f, 'servicio') ?? '').trim();
    out.push({ pais: String(g(f, 'pais') ?? 'AR').trim().toUpperCase() || 'AR', cliente, servicio: servicio || null, periodo, neto: aNumero(g(f, 'neto')), iva: aNumero(g(f, 'iva')), total: aNumero(g(f, 'total')) });
  }
  return out;
}

/** Alícuotas de IVA vigentes en Argentina (en %). */
export const ALICUOTAS_IVA = [0, 2.5, 5, 10.5, 21, 27] as const;

export const FRECUENCIAS = [
  { meses: 1, nombre: 'Mensual' },
  { meses: 2, nombre: 'Bimestral' },
  { meses: 3, nombre: 'Trimestral' },
  { meses: 4, nombre: 'Cuatrimestral' },
  { meses: 6, nombre: 'Semestral' },
  { meses: 12, nombre: 'Anual' },
] as const;

/** Cuántas cuotas tiene un contrato de `desde` a `hasta` (AAAA-MM, inclusive) cada `cadaMeses`. 0 si el rango no sirve. */
export function cantidadDeCuotas(desde: string, hasta: string, cadaMeses: number): number {
  if (!/^\d{4}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}$/.test(hasta) || cadaMeses < 1) return 0;
  const i = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const dif = i(hasta) - i(desde);
  return dif < 0 ? 0 : Math.floor(dif / cadaMeses) + 1;
}

/** IVA y total de un neto con una alícuota, redondeado a centavos. */
export function ivaDe(neto: number, alicuota: number): { iva: number; total: number } {
  const iva = Math.round(neto * alicuota) / 100;
  return { iva, total: Math.round((neto + iva) * 100) / 100 };
}

/** Montos mínimos de Factura de Crédito Electrónica MiPyME (igual que en packages/dominio/src/fce.ts). */
export const MINIMOS_FCE = [
  { desde: '2025-04-11', monto: 3_958_316 },
  { desde: '2026-04-14', monto: 5_549_862 },
];

/** Propone FCE o factura común según el cliente, el total en pesos y la fecha. */
export function propuestaFce(c: Pick<Cliente, 'recibeFce' | 'motivoSinFce'> | undefined, totalLocal: number, fecha: string): { fce: boolean; motivo: string } {
  if (!c?.recibeFce) return { fce: false, motivo: 'El cliente no está marcado como gran empresa que recibe FCE.' };
  if (c.motivoSinFce) return { fce: false, motivo: `El cliente no acepta FCE: ${c.motivoSinFce}.` };
  const m = [...MINIMOS_FCE].reverse().find((x) => x.desde <= fecha) ?? MINIMOS_FCE[0];
  if (totalLocal < m.monto) return { fce: false, motivo: `El total no llega al mínimo de FCE ($ ${m.monto.toLocaleString('es-AR')}).` };
  return { fce: true, motivo: `Gran empresa y el total supera el mínimo de FCE ($ ${m.monto.toLocaleString('es-AR')}).` };
}

/** Leyenda del tipo de cambio como va en las facturas: `TC BNA DIVISA VENTA $1629.00| 11/12/2026`. */
export const leyendaTipoCambio = (valor: number, fechaCotizacion: string) => {
  const [a, m, d] = fechaCotizacion.split('-');
  return `TC BNA DIVISA VENTA $${valor.toFixed(2)}| ${d}/${m}/${a}`;
};
