import type { ReactNode } from 'react';

/**
 * Catálogo de aplicaciones de la pantalla inicial (estilo launchpad de SAP Fiori).
 * Cada mosaico lleva a una pantalla. Se muestra si el usuario tiene el permiso.
 * Agregar una pantalla nueva = sumarla acá con su ruta, grupo e ícono.
 */
export interface Aplicacion {
  id: string;
  nombre: string;
  descripcion: string;
  ruta: string;
  grupo: 'Gestión' | 'Ventas y clientes' | 'Finanzas' | 'Operación' | 'Configuración' | 'Administración';
  /** Permiso que hace falta para verla. Para módulos de negocio, "<modulo>:ver". */
  permiso: string;
  /** Código del módulo del backend; si el módulo está en construcción, el mosaico lo dice. */
  modulo: string;
  icono: keyof typeof ICONOS;
}

export const GRUPOS: Aplicacion['grupo'][] = ['Gestión', 'Ventas y clientes', 'Finanzas', 'Operación', 'Configuración', 'Administración'];

export const APLICACIONES: Aplicacion[] = [
  { id: 'tablero', nombre: 'EERR de gestión', descripcion: 'Ingresos, egresos y resultado por mes', ruta: '/gestion', grupo: 'Gestión', permiso: 'gestion:ver', modulo: 'gestion', icono: 'grafico' },
  { id: 'accionistas', nombre: 'Vista de accionistas', descripcion: 'El año en una pantalla, en dólares', ruta: '/gestion/accionistas', grupo: 'Gestión', permiso: 'gestion:ver', modulo: 'gestion', icono: 'presentacion' },
  { id: 'ventas', nombre: 'Plan de facturación', descripcion: 'Qué facturar cada mes y en qué quedó', ruta: '/ventas', grupo: 'Ventas y clientes', permiso: 'ventas:ver', modulo: 'ventas', icono: 'factura' },
  { id: 'comprobantes', nombre: 'Comprobantes', descripcion: 'Facturas, notas de crédito y débito', ruta: '/ventas/comprobantes', grupo: 'Ventas y clientes', permiso: 'ventas:ver', modulo: 'ventas', icono: 'factura' },
  { id: 'cobranzas', nombre: 'Cobros y cuenta corriente', descripcion: 'Recibos, retenciones y diferencia de cambio', ruta: '/ventas/cobros', grupo: 'Ventas y clientes', permiso: 'ventas:ver', modulo: 'ventas', icono: 'cobro' },
  { id: 'proyectada', nombre: 'Cobranza proyectada', descripcion: 'Cuándo entra la plata', ruta: '/ventas/proyectada', grupo: 'Ventas y clientes', permiso: 'ventas:ver', modulo: 'ventas', icono: 'grafico' },
  { id: 'clientes', nombre: 'Clientes', descripcion: 'Datos fiscales y plazos de pago', ruta: '/ventas/clientes', grupo: 'Ventas y clientes', permiso: 'ventas:ver', modulo: 'ventas', icono: 'personas' },
  { id: 'contratos', nombre: 'Órdenes de compra', descripcion: 'Cartera vigente y renovaciones', ruta: '/m/contratos', grupo: 'Ventas y clientes', permiso: 'contratos:ver', modulo: 'contratos', icono: 'contrato' },
  { id: 'comercial', nombre: 'Oportunidades', descripcion: 'Pipeline y forecast ponderado', ruta: '/comercial', grupo: 'Ventas y clientes', permiso: 'comercial:ver', modulo: 'comercial', icono: 'objetivo' },
  { id: 'cotizador', nombre: 'Cotizador', descripcion: 'Propuestas con su EERR del deal', ruta: '/comercial/cotizador', grupo: 'Ventas y clientes', permiso: 'comercial:ver', modulo: 'comercial', icono: 'factura' },
  { id: 'diario', nombre: 'Libro diario', descripcion: 'Asientos manuales y automáticos', ruta: '/contabilidad', grupo: 'Finanzas', permiso: 'contabilidad:ver', modulo: 'contabilidad', icono: 'factura' },
  { id: 'balance', nombre: 'Sumas y saldos', descripcion: 'Balance de comprobación y mayor', ruta: '/contabilidad/sumas-y-saldos', grupo: 'Finanzas', permiso: 'contabilidad:ver', modulo: 'contabilidad', icono: 'grafico' },
  { id: 'iva', nombre: 'Libro IVA Ventas', descripcion: 'Base de la DDJJ de IVA', ruta: '/contabilidad/iva-ventas', grupo: 'Finanzas', permiso: 'contabilidad:ver', modulo: 'contabilidad', icono: 'impuesto' },
  { id: 'caja', nombre: 'Caja y bancos', descripcion: 'Movimientos, extractos y saldos', ruta: '/caja', grupo: 'Finanzas', permiso: 'caja:ver', modulo: 'caja', icono: 'banco' },
  { id: 'cheques', nombre: 'Cheques', descripcion: 'Cartera, depósitos y vencimientos', ruta: '/caja/cheques', grupo: 'Finanzas', permiso: 'caja:ver', modulo: 'caja', icono: 'cobro' },
  { id: 'fondos', nombre: 'Fondos de inversión', descripcion: 'Tenencia y rendimiento', ruta: '/caja/fondos', grupo: 'Finanzas', permiso: 'caja:ver', modulo: 'caja', icono: 'grafico' },
  { id: 'compras', nombre: 'Compras y pagos', descripcion: 'Facturas recibidas y órdenes de pago', ruta: '/compras', grupo: 'Finanzas', permiso: 'compras:ver', modulo: 'compras', icono: 'carrito' },
  { id: 'sueldos', nombre: 'Sueldos', descripcion: 'Sueldos, cargas sociales y retenciones de Ganancias', ruta: '/compras/sueldos', grupo: 'Finanzas', permiso: 'compras:ver', modulo: 'compras', icono: 'personas' },
  { id: 'impuestos', nombre: 'Retenciones sufridas', descripcion: 'Las que practicaron los clientes', ruta: '/ventas/retenciones', grupo: 'Finanzas', permiso: 'ventas:ver', modulo: 'ventas', icono: 'impuesto' },
  { id: 'proyectos', nombre: 'Proyectos y horas', descripcion: 'Contratos vs. horas entregadas y ocupación', ruta: '/proyectos', grupo: 'Operación', permiso: 'proyectos:ver', modulo: 'proyectos', icono: 'reloj' },
  { id: 'novedades', nombre: 'Novedades de sueldos', descripcion: 'Lo que necesita el estudio para liquidar', ruta: '/rrhh/novedades', grupo: 'Operación', permiso: 'rrhh:ver', modulo: 'rrhh', icono: 'factura' },
  { id: 'carga-horas', nombre: 'Carga de horas', descripcion: 'Horas por persona y proyecto', ruta: '/proyectos/horas', grupo: 'Operación', permiso: 'proyectos:ver', modulo: 'proyectos', icono: 'reloj' },
  { id: 'margen', nombre: 'Margen real', descripcion: 'Facturado menos costo de horas', ruta: '/proyectos/margen', grupo: 'Gestión', permiso: 'proyectos:ver', modulo: 'proyectos', icono: 'grafico' },
  { id: 'rrhh', nombre: 'Legajos y licencias', descripcion: 'Personal, sueldos y vacaciones', ruta: '/rrhh', grupo: 'Operación', permiso: 'rrhh:ver', modulo: 'rrhh', icono: 'personas' },
  { id: 'plan-cuentas', nombre: 'Plan de cuentas', descripcion: 'Cuentas contables y rubros del EERR', ruta: '/contabilidad/plan', grupo: 'Configuración', permiso: 'contabilidad:ver', modulo: 'contabilidad', icono: 'engranaje' },
  { id: 'proveedores', nombre: 'Proveedores', descripcion: 'Datos fiscales y cuentas de gasto', ruta: '/compras/proveedores', grupo: 'Configuración', permiso: 'compras:ver', modulo: 'compras', icono: 'carrito' },
  { id: 'maestros', nombre: 'Datos maestros', descripcion: 'Parámetros generales', ruta: '/m/maestros', grupo: 'Configuración', permiso: 'maestros:ver', modulo: 'maestros', icono: 'engranaje' },
  { id: 'asistente', nombre: 'Asistente', descripcion: 'Preguntá cómo hacer algo', ruta: '/m/asistente', grupo: 'Configuración', permiso: 'asistente:ver', modulo: 'asistente', icono: 'chat' },
  { id: 'usuarios', nombre: 'Usuarios', descripcion: 'Altas, roles y accesos', ruta: '/admin/usuarios', grupo: 'Administración', permiso: 'plataforma:usuarios_ver', modulo: 'plataforma', icono: 'usuario' },
  { id: 'roles', nombre: 'Roles y permisos', descripcion: 'Qué puede hacer cada rol', ruta: '/admin/roles', grupo: 'Administración', permiso: 'plataforma:roles_ver', modulo: 'plataforma', icono: 'escudo' },
  { id: 'sociedades', nombre: 'Sociedades', descripcion: 'Empresas del grupo y accionistas', ruta: '/admin/sociedades', grupo: 'Administración', permiso: 'plataforma:sociedades_ver', modulo: 'plataforma', icono: 'edificio' },
  { id: 'tipo-cambio', nombre: 'Tipo de cambio', descripcion: 'Cotizaciones y su evolución', ruta: '/admin/tipo-cambio', grupo: 'Administración', permiso: 'plataforma:tipo_cambio_ver', modulo: 'plataforma', icono: 'moneda' },
  { id: 'auditoria', nombre: 'Auditoría', descripcion: 'Quién cambió qué y cuándo', ruta: '/admin/auditoria', grupo: 'Administración', permiso: 'plataforma:auditoria_ver', modulo: 'plataforma', icono: 'historial' },
];

const trazo = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export const ICONOS = {
  grafico: trazo(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  presentacion: trazo(<><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M12 16v4M8 20h8M7 12l3-3 3 2 4-4" /></>),
  factura: trazo(<><path d="M6 2h9l5 5v15H6z" /><path d="M14 2v6h6M9 13h8M9 17h6" /></>),
  cobro: trazo(<><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 10v4M18 10v4" /></>),
  contrato: trazo(<><path d="M5 3h10l4 4v14H5z" /><path d="M9 9h6M9 13h6M9 17l2 1 3-3" /></>),
  objetivo: trazo(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>),
  banco: trazo(<><path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18" /></>),
  carrito: trazo(<><path d="M2 3h3l2.5 12h11L21 7H6.5" /><circle cx="9" cy="19.5" r="1.5" /><circle cx="17" cy="19.5" r="1.5" /></>),
  impuesto: trazo(<><path d="M19 5L5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>),
  reloj: trazo(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  personas: trazo(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.5 0 4 1.5 4.5 4" /></>),
  engranaje: trazo(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  chat: trazo(<><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>),
  usuario: trazo(<><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5" /></>),
  escudo: trazo(<><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" /><path d="M9 12l2 2 4-4" /></>),
  edificio: trazo(<><path d="M4 21V5l8-3v19M12 8h8v13M2 21h20M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2" /></>),
  moneda: trazo(<><circle cx="12" cy="12" r="9" /><path d="M15 8.5c-.7-.9-1.8-1.5-3-1.5-1.9 0-3 1-3 2.3 0 3.2 6 1.8 6 5 0 1.3-1.2 2.4-3 2.4-1.4 0-2.6-.6-3.2-1.6M12 5v2M12 17v2" /></>),
  historial: trazo(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 8v4l3 2" /></>),
};

/** La aplicación de una ruta: la de ruta exacta o, si no hay, la de prefijo más largo. */
export const aplicacionDeRuta = (ruta: string) =>
  APLICACIONES.find((a) => a.ruta === ruta) ?? APLICACIONES.filter((a) => a.ruta !== '/' && ruta.startsWith(a.ruta)).sort((a, b) => b.ruta.length - a.ruta.length)[0];
