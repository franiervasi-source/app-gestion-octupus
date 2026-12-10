/** Tipos y textos del módulo comercial. */
export type Etapa = 'prospecto' | 'calificada' | 'propuesta' | 'negociacion' | 'ganada' | 'perdida';
export const ETAPAS: Etapa[] = ['prospecto', 'calificada', 'propuesta', 'negociacion', 'ganada', 'perdida'];
export const NOMBRE_ETAPA: Record<Etapa, string> = { prospecto: 'Prospecto', calificada: 'Calificada', propuesta: 'Propuesta enviada', negociacion: 'Negociación', ganada: 'Ganada', perdida: 'Perdida' };
export const PROBABILIDAD: Record<Etapa, number> = { prospecto: 0.1, calificada: 0.25, propuesta: 0.5, negociacion: 0.75, ganada: 1, perdida: 0 };

export interface Oportunidad {
  id: string;
  clienteId: string | null;
  prospecto: string | null;
  cliente: string;
  nombre: string;
  unidadNegocioId: string | null;
  unidadNegocio: string | null;
  etapa: Etapa;
  probabilidad: string | null;
  probabilidadEfectiva: number;
  moneda: string;
  montoMensual: string | null;
  meses: number | null;
  montoUnico: string | null;
  valorTotal: string;
  fechaCierre: string | null;
  inicioEstimado: string | null;
  referenciaCrm: string | null;
  motivoPerdida: string | null;
  notas: string | null;
  propuestas: { id: string; version: number; estado: string }[];
}

export interface Perfil { id: string; nombre: string; salario: string; porcentajeCostoCompania: string; adicionalRRHH: string; horasMes: string; moneda: string; vigenteDesde: string; activo: boolean; costoMensual: string; costoHora: string }

export type TipoLinea = 'servicios' | 'suscripcion' | 'managed' | 'producto';
export const NOMBRE_TIPO: Record<TipoLinea, string> = { servicios: 'Servicios profesionales', suscripcion: 'Suscripción', managed: 'Managed services', producto: 'Producto' };

export interface LineaEditable { tipo: TipoLinea; descripcion: string; perfilId: string | null; cantidad: string; horas: string; costoUnitario: string; precioUnitario: string }

export interface Eerr { ventas: string; costoDirecto: string; impuestos: string; contribucionMarginal: string; margenPorcentaje: number | null; comisionVenta: string; resultado: string; ventasPorTipo: Record<TipoLinea, string>; costoPorTipo: Record<TipoLinea, string> }

/** Pasa las líneas del editor al formato de la API (números o null). */
export function lineasParaApi(ls: LineaEditable[]) {
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  return ls
    .filter((l) => l.descripcion.trim())
    .map((l) => ({ tipo: l.tipo, descripcion: l.descripcion.trim(), perfilId: l.perfilId || null, cantidad: n(l.cantidad) ?? 1, horas: n(l.horas), costoUnitario: l.perfilId ? null : n(l.costoUnitario), precioUnitario: n(l.precioUnitario) }));
}
