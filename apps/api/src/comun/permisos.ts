/**
 * Catálogo de módulos y permisos. Un permiso es "modulo:accion".
 * Agregar un módulo = sumarlo acá; el menú y el editor de roles lo toman solos.
 */
export interface DefinicionModulo {
  codigo: string;
  nombre: string;
  descripcion: string;
  estado: 'disponible' | 'en_construccion';
  permisos: { codigo: string; nombre: string }[];
}

const estandar = (m: string) => [
  { codigo: `${m}:ver`, nombre: 'Ver' },
  { codigo: `${m}:editar`, nombre: 'Crear y editar' },
  { codigo: `${m}:aprobar`, nombre: 'Aprobar y cerrar' },
  { codigo: `${m}:exportar`, nombre: 'Exportar' },
];

export const MODULOS: DefinicionModulo[] = [
  { codigo: 'gestion', nombre: 'Tablero y reportes', descripcion: 'EERR de gestión, vista de accionistas', estado: 'disponible', permisos: estandar('gestion') },
  { codigo: 'ventas', nombre: 'Ventas y facturación', descripcion: 'Clientes, plan de facturación, comprobantes, cobranzas, cuenta corriente, diferencia de cambio', estado: 'disponible', permisos: estandar('ventas') },
  { codigo: 'contabilidad', nombre: 'Contabilidad', descripcion: 'Plan de cuentas, asientos, libro diario, mayor, IVA y exportes para el estudio contable', estado: 'disponible', permisos: estandar('contabilidad') },
  { codigo: 'contratos', nombre: 'Órdenes de compra y clientes', descripcion: 'OC, contratos, cartera vigente, renovaciones', estado: 'en_construccion', permisos: estandar('contratos') },
  { codigo: 'caja', nombre: 'Caja y bancos', descripcion: 'Cuentas, movimientos, extractos y su clasificación', estado: 'disponible', permisos: estandar('caja') },
  { codigo: 'compras', nombre: 'Compras y pagos', descripcion: 'Proveedores, facturas recibidas, pagos, IVA compras y retenciones practicadas', estado: 'disponible', permisos: estandar('compras') },
  { codigo: 'comercial', nombre: 'Oportunidades y cotización', descripcion: 'Pipeline, forecast, cotizador y matriz de costos', estado: 'disponible', permisos: estandar('comercial') },
  { codigo: 'proyectos', nombre: 'Proyectos y horas', descripcion: 'Proyectos, contrato mensual, horas entregadas, ocupación y margen real', estado: 'disponible', permisos: estandar('proyectos') },
  {
    codigo: 'rrhh',
    nombre: 'Recursos humanos',
    descripcion: 'Legajos, sueldos, licencias, vacaciones y novedades de liquidación',
    estado: 'disponible',
    permisos: [...estandar('rrhh'), { codigo: 'rrhh:ver_sueldos', nombre: 'Ver sueldos y liquidaciones' }],
  },
  { codigo: 'maestros', nombre: 'Configuración de negocio', descripcion: 'Clientes, proveedores, plan de cuentas, mapeo de conceptos, parámetros de costo', estado: 'en_construccion', permisos: estandar('maestros') },
  {
    codigo: 'plataforma',
    nombre: 'Administración',
    descripcion: 'Usuarios, roles, sociedades, tipo de cambio, auditoría',
    estado: 'disponible',
    permisos: [
      { codigo: 'plataforma:usuarios_ver', nombre: 'Ver usuarios' },
      { codigo: 'plataforma:usuarios_editar', nombre: 'Crear y editar usuarios' },
      { codigo: 'plataforma:roles_ver', nombre: 'Ver roles' },
      { codigo: 'plataforma:roles_editar', nombre: 'Crear y editar roles' },
      { codigo: 'plataforma:sociedades_ver', nombre: 'Ver sociedades y accionistas' },
      { codigo: 'plataforma:sociedades_editar', nombre: 'Editar sociedades y accionistas' },
      { codigo: 'plataforma:tipo_cambio_ver', nombre: 'Ver tipo de cambio' },
      { codigo: 'plataforma:tipo_cambio_editar', nombre: 'Cargar tipo de cambio' },
      { codigo: 'plataforma:auditoria_ver', nombre: 'Ver auditoría' },
      { codigo: 'plataforma:auditoria_revertir', nombre: 'Revertir cambios' },
    ],
  },
  { codigo: 'asistente', nombre: 'Asistente', descripcion: 'Preguntas sobre cómo usar la app', estado: 'en_construccion', permisos: [{ codigo: 'asistente:ver', nombre: 'Usar el asistente' }] },
];

export const TODOS_LOS_PERMISOS = MODULOS.flatMap((m) => m.permisos.map((p) => p.codigo));
export const esPermisoValido = (p: string) => TODOS_LOS_PERMISOS.includes(p);
