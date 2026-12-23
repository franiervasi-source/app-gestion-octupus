/**
 * Esquema de la base de la app de gestión Octupus (Drizzle ORM).
 * Convenciones: tablas y columnas en snake_case, montos numeric exactos,
 * nada se borra físicamente (se desactiva o se anula) y toda tabla de negocio
 * queda auditada por triggers de PostgreSQL (migración 0001_auditoria.sql).
 * Para cambiar el esquema: editar este archivo y correr `pnpm db:generate`.
 */
import { relations, sql } from 'drizzle-orm';
import { type AnyPgColumn, bigserial, boolean, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

const ts = (n: string) => timestamp(n, { withTimezone: true, mode: 'date' });
const trazabilidad = {
  creadoEl: ts('creado_el').notNull().defaultNow(),
  creadoPor: uuid('creado_por'),
  modificadoEl: ts('modificado_el').notNull().defaultNow(),
  modificadoPor: uuid('modificado_por'),
};

// ───────────────────────── Organización ─────────────────────────

export const monedas = pgTable('monedas', {
  codigo: varchar('codigo', { length: 3 }).primaryKey(), // ISO 4217
  nombre: text('nombre').notNull(),
  simbolo: text('simbolo').notNull(),
  decimales: integer('decimales').notNull().default(2),
});

export const sociedades = pgTable('sociedades', {
  id: uuid('id').primaryKey().defaultRandom(),
  codigo: text('codigo').notNull().unique(), // ej. PZQ-AR
  razonSocial: text('razon_social').notNull(),
  nombreCorto: text('nombre_corto').notNull(),
  pais: varchar('pais', { length: 2 }).notNull(), // AR, MX, CO
  identificacionFiscal: text('identificacion_fiscal'), // CUIT, RFC, NIT
  /** Domicilio e inscripción en Ingresos Brutos que van impresos en los recibos. */
  domicilio: text('domicilio'),
  ingresosBrutos: text('ingresos_brutos'),
  monedaFuncional: varchar('moneda_funcional', { length: 3 }).notNull().references(() => monedas.codigo),
  activa: boolean('activa').notNull().default(true),
  ...trazabilidad,
});

export const accionistas = pgTable('accionistas', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  activo: boolean('activo').notNull().default(true),
  ...trazabilidad,
});

/** Quién posee qué porcentaje de qué sociedad. La dueña es un accionista o una sociedad. */
export const participaciones = pgTable('participaciones', {
  id: uuid('id').primaryKey().defaultRandom(),
  accionistaId: uuid('accionista_id').references(() => accionistas.id),
  sociedadDuenaId: uuid('sociedad_duena_id').references(() => sociedades.id),
  sociedadPoseidaId: uuid('sociedad_poseida_id').notNull().references(() => sociedades.id),
  porcentaje: numeric('porcentaje', { precision: 9, scale: 6 }).notNull(), // 0..1
  vigenteDesde: date('vigente_desde').notNull(),
  vigenteHasta: date('vigente_hasta'),
  ...trazabilidad,
});

export const tiposCotizacion = pgTable('tipos_cotizacion', {
  codigo: text('codigo').primaryKey(), // BNA_VENDEDOR, BNA_COMPRADOR, CCL, DOF
  nombre: text('nombre').notNull(),
  descripcion: text('descripcion'),
});

/** Serie histórica de tipos de cambio: una fila por fecha, moneda, base y tipo. */
export const cotizaciones = pgTable(
  'cotizaciones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fecha: date('fecha').notNull(),
    moneda: varchar('moneda', { length: 3 }).notNull().references(() => monedas.codigo),
    monedaBase: varchar('moneda_base', { length: 3 }).notNull().references(() => monedas.codigo),
    tipo: text('tipo').notNull().references(() => tiposCotizacion.codigo),
    valor: numeric('valor', { precision: 18, scale: 6 }).notNull(),
    fuente: text('fuente'),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cotizaciones_unica').on(t.fecha, t.moneda, t.monedaBase, t.tipo), index('cotizaciones_busqueda').on(t.moneda, t.monedaBase, t.tipo, t.fecha)],
);

// ───────────────────────── Seguridad ─────────────────────────

export const usuarios = pgTable('usuarios', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  nombre: text('nombre').notNull(),
  hashClave: text('hash_clave').notNull(),
  debeCambiarClave: boolean('debe_cambiar_clave').notNull().default(true),
  activo: boolean('activo').notNull().default(true),
  mfaSecretoCifrado: text('mfa_secreto_cifrado'),
  mfaActivo: boolean('mfa_activo').notNull().default(false),
  /** Cómo se verifica el segundo factor: 'email' (código por mail en cada ingreso) o 'totp' (app autenticadora). */
  segundoFactor: text('segundo_factor').notNull().default('email'),
  intentosFallidos: integer('intentos_fallidos').notNull().default(0),
  bloqueadoHasta: ts('bloqueado_hasta'),
  ultimoIngreso: ts('ultimo_ingreso'),
  ...trazabilidad,
});

export const codigosRecuperacion = pgTable('codigos_recuperacion', {
  id: uuid('id').primaryKey().defaultRandom(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  hash: text('hash').notNull(),
  usadoEl: ts('usado_el'),
  creadoEl: ts('creado_el').notNull().defaultNow(),
});

/** Códigos de ingreso enviados por email. Se guarda solo el hash; vencen a los 10 minutos. */
export const codigosIngreso = pgTable(
  'codigos_ingreso',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sesionId: uuid('sesion_id').notNull().references(() => sesiones.id, { onDelete: 'cascade' }),
    usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    hash: text('hash').notNull(),
    intentos: integer('intentos').notNull().default(0),
    expiraEl: ts('expira_el').notNull(),
    usadoEl: ts('usado_el'),
    creadoEl: ts('creado_el').notNull().defaultNow(),
  },
  (t) => [index('codigos_ingreso_sesion').on(t.sesionId)],
);

export const sesiones = pgTable(
  'sesiones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    mfaVerificada: boolean('mfa_verificada').notNull().default(false),
    mfaSecretoAlta: text('mfa_secreto_alta'), // secreto cifrado mientras se da de alta el 2FA
    creadaEl: ts('creada_el').notNull().defaultNow(),
    ultimaActividad: ts('ultima_actividad').notNull().defaultNow(),
    expiraEl: ts('expira_el').notNull(),
    cerradaEl: ts('cerrada_el'),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [index('sesiones_usuario').on(t.usuarioId)],
);

export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull().unique(),
  descripcion: text('descripcion'),
  esSistema: boolean('es_sistema').notNull().default(false),
  ...trazabilidad,
});

/** Permiso con formato "modulo:accion", ej. "ventas:ver", "rrhh:ver_sueldos". */
export const rolesPermisos = pgTable(
  'roles_permisos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    rolId: uuid('rol_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    permiso: text('permiso').notNull(),
  },
  (t) => [uniqueIndex('roles_permisos_unico').on(t.rolId, t.permiso)],
);

/** Rol de un usuario en una sociedad. Sin sociedad = vale para todas. */
export const asignacionesRol = pgTable(
  'asignaciones_rol',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
    rolId: uuid('rol_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    sociedadId: uuid('sociedad_id').references(() => sociedades.id),
  },
  (t) => [uniqueIndex('asignaciones_rol_unica').on(t.usuarioId, t.rolId, sql`coalesce(${t.sociedadId}, '00000000-0000-0000-0000-000000000000'::uuid)`)],
);

/** Registro de auditoría: lo escriben los triggers de PostgreSQL, no el código. */
export const auditoria = pgTable(
  'auditoria',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tabla: text('tabla').notNull(),
    registroId: text('registro_id').notNull(),
    accion: text('accion').notNull(), // INSERT, UPDATE, DELETE
    antes: jsonb('antes'),
    despues: jsonb('despues'),
    usuarioId: uuid('usuario_id'),
    ip: text('ip'),
    revierteA: integer('revierte_a'),
    fecha: ts('fecha').notNull().defaultNow(),
  },
  (t) => [index('auditoria_registro').on(t.tabla, t.registroId), index('auditoria_fecha').on(t.fecha)],
);

/** Inicios de sesión, fallos, bloqueos y cambios de 2FA. */
export const eventosSeguridad = pgTable(
  'eventos_seguridad',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    usuarioId: uuid('usuario_id'),
    email: text('email'),
    tipo: text('tipo').notNull(),
    detalle: text('detalle'),
    ip: text('ip'),
    fecha: ts('fecha').notNull().defaultNow(),
  },
  (t) => [index('eventos_seguridad_fecha').on(t.fecha)],
);

export const rolesRelaciones = relations(roles, ({ many }) => ({ permisos: many(rolesPermisos) }));
export const rolesPermisosRelaciones = relations(rolesPermisos, ({ one }) => ({ rol: one(roles, { fields: [rolesPermisos.rolId], references: [roles.id] }) }));

// ───────────────────────── Ventas y cobranzas ─────────────────────────

export const clientes = pgTable(
  'clientes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    nombre: text('nombre').notNull(), // como se lo nombra en el día a día (Gantt)
    razonSocial: text('razon_social'),
    /** Cómo se llama en APPLYSYS (por ejemplo AMX (CLARO)PQ): la copia de APPLYSYS lo usa para reconocerlo. */
    nombreApplysys: text('nombre_applysys'),
    identificacionFiscal: text('identificacion_fiscal'), // CUIT, RFC, NIT
    condicionIva: text('condicion_iva'), // RI, Exento, Exterior...
    email: text('email'),
    /** Días desde la emisión hasta el vencimiento. */
    plazoPagoDias: integer('plazo_pago_dias').notNull().default(30),
    monedaFacturacion: varchar('moneda_facturacion', { length: 3 }).notNull().default('USD').references(() => monedas.codigo),
    /** Gran empresa obligada a recibir Factura de Crédito Electrónica MiPyME. */
    recibeFce: boolean('recibe_fce').notNull().default(false),
    /** Si no acepta FCE aunque esté obligada (cuestiones impositivas propias), el motivo. */
    motivoSinFce: text('motivo_sin_fce'),
    notas: text('notas'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('clientes_sociedad_nombre').on(t.sociedadId, sql`lower(${t.nombre})`)],
);

/** Línea de servicio que se le factura a un cliente (una fila del Gantt). */
export const servicios = pgTable(
  'servicios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id').notNull().references(() => clientes.id),
    descripcion: text('descripcion').notNull(),
    ordenCompra: text('orden_compra'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('servicios_cliente_descripcion').on(t.clienteId, sql`lower(${t.descripcion})`)],
);

/** Cuota del plan de facturación: lo que hay que facturar de un servicio en un mes. */
export const cuotas = pgTable(
  'cuotas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    servicioId: uuid('servicio_id').notNull().references(() => servicios.id),
    periodo: date('periodo').notNull(), // primer día del mes de servicio
    moneda: varchar('moneda', { length: 3 }).notNull().references(() => monedas.codigo),
    neto: numeric('neto', { precision: 18, scale: 2 }),
    iva: numeric('iva', { precision: 18, scale: 2 }),
    total: numeric('total', { precision: 18, scale: 2 }),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [index('cuotas_servicio_periodo').on(t.servicioId, t.periodo)], // puede haber más de una cuota por mes (ej. dos facturas de Edenor en nov-26)
);

/** Factura, nota de crédito o nota de débito emitida. */
export const comprobantes = pgTable(
  'comprobantes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    clienteId: uuid('cliente_id').notNull().references(() => clientes.id),
    tipo: varchar('tipo', { length: 2 }).notNull(), // FC, NC, ND
    letra: varchar('letra', { length: 1 }), // A, B, E (Argentina)
    numero: text('numero').notNull(), // 0007-00000262
    fecha: date('fecha').notNull(),
    vencimiento: date('vencimiento'),
    moneda: varchar('moneda', { length: 3 }).notNull().references(() => monedas.codigo),
    tipoCambio: numeric('tipo_cambio', { precision: 18, scale: 6 }).notNull().default('1'),
    neto: numeric('neto', { precision: 18, scale: 2 }).notNull(),
    iva: numeric('iva', { precision: 18, scale: 2 }).notNull().default('0'),
    total: numeric('total', { precision: 18, scale: 2 }).notNull(),
    /** Total en la moneda funcional de la sociedad (total × tipo de cambio). */
    totalLocal: numeric('total_local', { precision: 18, scale: 2 }).notNull(),
    detalle: text('detalle'),
    ordenCompra: text('orden_compra'),
    aplicaA: uuid('aplica_a'), // NC/ND → factura
    /** Factura de Crédito Electrónica MiPyME. */
    fce: boolean('fce').notNull().default(false),
    /** Copiado de APPLYSYS (2026): ya está en el diario copiado, no genera asiento. */
    historico: boolean('historico').notNull().default(false),
    cae: text('cae'),
    anulado: boolean('anulado').notNull().default(false),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('comprobantes_numero').on(t.sociedadId, t.tipo, t.letra, t.numero), index('comprobantes_cliente').on(t.clienteId)],
);

/** Qué factura cubre qué cuota del Gantt (una cuota puede tener varias facturas y al revés). */
export const cuotasComprobantes = pgTable(
  'cuotas_comprobantes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cuotaId: uuid('cuota_id').notNull().references(() => cuotas.id),
    comprobanteId: uuid('comprobante_id').notNull().references(() => comprobantes.id),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cuotas_comprobantes_par').on(t.cuotaId, t.comprobanteId)],
);

/** Recibo de cobro, con las retenciones que practicó el cliente. Importes en moneda local. */
export const cobros = pgTable('cobros', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
  clienteId: uuid('cliente_id').notNull().references(() => clientes.id),
  numero: text('numero'),
  fecha: date('fecha').notNull(),
  formaPago: text('forma_pago').notNull().default('Transferencia'),
  cuenta: text('cuenta'),
  /** Cuenta de tesorería donde entró el dinero; el asiento usa su cuenta contable. */
  cuentaTesoreriaId: uuid('cuenta_tesoreria_id').references((): AnyPgColumn => cuentasTesoreria.id),
  recibido: numeric('recibido', { precision: 18, scale: 2 }).notNull(),
  retIva: numeric('ret_iva', { precision: 18, scale: 2 }).notNull().default('0'),
  retGanancias: numeric('ret_ganancias', { precision: 18, scale: 2 }).notNull().default('0'),
  retSuss: numeric('ret_suss', { precision: 18, scale: 2 }).notNull().default('0'),
  retIibb: numeric('ret_iibb', { precision: 18, scale: 2 }).notNull().default('0'),
  observaciones: text('observaciones'),
  /** Copiado de APPLYSYS (2026): ya está en el diario copiado, no genera asiento. */
  historico: boolean('historico').notNull().default(false),
  anulado: boolean('anulado').notNull().default(false),
  ...trazabilidad,
});

/** Formas de cobro de un recibo (como APPLYSYS): transferencia o efectivo a una cuenta, o cheque de terceros a la cartera. */
export const cobrosMedios = pgTable('cobros_medios', {
  id: uuid('id').primaryKey().defaultRandom(),
  cobroId: uuid('cobro_id').notNull().references(() => cobros.id),
  forma: text('forma').notNull(), // transferencia, efectivo, cheque_tercero
  cuentaTesoreriaId: uuid('cuenta_tesoreria_id').references((): AnyPgColumn => cuentasTesoreria.id),
  importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
  chequeId: uuid('cheque_id').references((): AnyPgColumn => cheques.id),
  numeroCheque: text('numero_cheque'),
  fechaPago: date('fecha_pago'),
  banco: text('banco'),
  librador: text('librador'),
  cuitLibrador: text('cuit_librador'),
  comentario: text('comentario'),
  ...trazabilidad,
});

export const cobrosAplicaciones = pgTable('cobros_aplicaciones', {
  id: uuid('id').primaryKey().defaultRandom(),
  cobroId: uuid('cobro_id').notNull().references(() => cobros.id),
  comprobanteId: uuid('comprobante_id').notNull().references(() => comprobantes.id),
  importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
  ...trazabilidad,
});

// ───────────────────────── Contabilidad ─────────────────────────

/** Plan de cuentas de cada sociedad. Solo las cuentas imputables reciben asientos. */
export const cuentas = pgTable(
  'cuentas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    codigo: text('codigo').notNull(), // 1.1.02.01
    nombre: text('nombre').notNull(),
    tipo: text('tipo').notNull(), // activo, pasivo, patrimonio, ingreso, egreso
    imputable: boolean('imputable').notNull().default(true),
    /** Rubro del EERR de gestión (ej. "RRHH > Sueldos"). */
    rubroGestion: text('rubro_gestion'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cuentas_sociedad_codigo').on(t.sociedadId, t.codigo)],
);

/** Qué cuenta usa cada asiento automático en cada sociedad. */
export const cuentasAutomaticas = pgTable(
  'cuentas_automaticas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    clave: text('clave').notNull(),
    cuentaId: uuid('cuenta_id').notNull().references(() => cuentas.id),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cuentas_automaticas_clave').on(t.sociedadId, t.clave)],
);

export const asientos = pgTable(
  'asientos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    ejercicio: integer('ejercicio').notNull(),
    /** Correlativo por sociedad y ejercicio (libro diario). */
    numero: integer('numero').notNull(),
    fecha: date('fecha').notNull(),
    descripcion: text('descripcion').notNull(),
    origen: text('origen').notNull().default('manual'), // manual, comprobante, cobro, anulacion
    origenId: uuid('origen_id'),
    anulaA: uuid('anula_a'),
    anulado: boolean('anulado').notNull().default(false),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('asientos_numero').on(t.sociedadId, t.ejercicio, t.numero), index('asientos_fecha').on(t.sociedadId, t.fecha), index('asientos_origen').on(t.origen, t.origenId)],
);

export const asientosLineas = pgTable(
  'asientos_lineas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    asientoId: uuid('asiento_id').notNull().references(() => asientos.id),
    orden: integer('orden').notNull(),
    cuentaId: uuid('cuenta_id').notNull().references(() => cuentas.id),
    debe: numeric('debe', { precision: 18, scale: 2 }).notNull().default('0'),
    haber: numeric('haber', { precision: 18, scale: 2 }).notNull().default('0'),
    detalle: text('detalle'),
    ...trazabilidad,
  },
  (t) => [index('asientos_lineas_asiento').on(t.asientoId), index('asientos_lineas_cuenta').on(t.cuentaId)],
);

/** Hasta qué fecha está cerrada la contabilidad de una sociedad: no se puede registrar antes. */
export const cierresContables = pgTable('cierres_contables', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().unique().references(() => sociedades.id),
  cerradoHasta: date('cerrado_hasta').notNull(),
  ...trazabilidad,
});

// ───────────────────────── Caja, bancos y gestión ─────────────────────────

/** Bancos, cajas, fondos y tarjetas de cada sociedad. */
export const cuentasTesoreria = pgTable(
  'cuentas_tesoreria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    nombre: text('nombre').notNull(), // como figura en el extracto: BBVA, Galicia, Caja
    tipo: text('tipo').notNull().default('banco'), // banco, caja, inversion, tarjeta, exterior
    moneda: varchar('moneda', { length: 3 }).notNull().default('ARS').references(() => monedas.codigo),
    cuentaContableId: uuid('cuenta_contable_id').references(() => cuentas.id),
    saldoInicial: numeric('saldo_inicial', { precision: 18, scale: 2 }).notNull().default('0'),
    fechaSaldoInicial: date('fecha_saldo_inicial'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cuentas_tesoreria_nombre').on(t.sociedadId, sql`lower(${t.nombre})`)],
);

/** Rubros del EERR de gestión: categoría > subcategoría (ej. RRHH > Sueldos). */
export const rubrosGestion = pgTable(
  'rubros_gestion',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoria: text('categoria').notNull(),
    subcategoria: text('subcategoria').notNull(),
    orden: integer('orden').notNull().default(100),
    /** Movimientos que no son ingreso ni gasto (transferencias entre cuentas, aportes): no suman al resultado. */
    excluirDelResultado: boolean('excluir_del_resultado').notNull().default(false),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('rubros_gestion_nombre').on(sql`lower(${t.categoria})`, sql`lower(${t.subcategoria})`)],
);

export const movimientosTesoreria = pgTable(
  'movimientos_tesoreria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    cuentaTesoreriaId: uuid('cuenta_tesoreria_id').notNull().references(() => cuentasTesoreria.id),
    fecha: date('fecha').notNull(),
    concepto: text('concepto').notNull(),
    detalle: text('detalle'),
    /** Positivo = entra plata (crédito); negativo = sale (débito). En la moneda de la cuenta. */
    importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
    rubroId: uuid('rubro_id').references(() => rubrosGestion.id),
    clasificadoPor: text('clasificado_por'), // importacion, regla, historia, usuario
    nota: text('nota'),
    origen: text('origen').notNull().default('manual'), // importado, manual
    /** Evita importar dos veces el mismo movimiento. */
    claveImportacion: text('clave_importacion'),
    ...trazabilidad,
  },
  (t) => [index('movimientos_tesoreria_fecha').on(t.sociedadId, t.fecha), uniqueIndex('movimientos_tesoreria_clave').on(t.cuentaTesoreriaId, t.claveImportacion)],
);

/** Reglas para clasificar solos los movimientos (texto que contiene el concepto o el detalle → rubro). */
export const reglasRubro = pgTable('reglas_rubro', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
  patron: text('patron').notNull(),
  signo: text('signo').notNull().default('ambos'), // ingreso, egreso, ambos
  rubroId: uuid('rubro_id').notNull().references(() => rubrosGestion.id),
  prioridad: integer('prioridad').notNull().default(100),
  activo: boolean('activo').notNull().default(true),
  ...trazabilidad,
});

// ───────────────────────── Compras y pagos ─────────────────────────

export const proveedores = pgTable(
  'proveedores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    nombre: text('nombre').notNull(),
    razonSocial: text('razon_social'),
    identificacionFiscal: text('identificacion_fiscal'),
    condicionIva: text('condicion_iva'),
    /** Cuenta de gasto que se propone en sus facturas. */
    cuentaGastoId: uuid('cuenta_gasto_id').references(() => cuentas.id),
    email: text('email'),
    cbu: text('cbu'),
    plazoPagoDias: integer('plazo_pago_dias').notNull().default(30),
    /** Si se le practica retención de Ganancias al pagarle (régimen general). */
    sujetoRetencion: boolean('sujeto_retencion').notNull().default(false),
    /** Código de régimen de la RG 830 por el que se le paga (94 servicios, 78 bienes, 119 profesionales...). */
    regimenGanancias: integer('regimen_ganancias'),
    inscriptoGanancias: boolean('inscripto_ganancias').notNull().default(true),
    /** Certificado de exclusión de retenciones de Ganancias vigente hasta esta fecha. */
    exclusionGananciasHasta: date('exclusion_ganancias_hasta'),
    /** Por qué se le retiene o no (lo ve quien arme la próxima orden de pago). */
    /** Proveedor de sueldos (sueldos, cargas sociales, retenciones de Ganancias): además aparece en la pestaña Sueldos. */
    sueldos: boolean('sueldos').notNull().default(false),
    retencionMotivo: text('retencion_motivo'),
    /** Quién y cuándo decidió si se le retiene; vacío = todavía nadie lo definió. */
    retencionDefinidaPor: uuid('retencion_definida_por').references((): AnyPgColumn => usuarios.id),
    retencionDefinidaEl: ts('retencion_definida_el'),
    notas: text('notas'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('proveedores_sociedad_nombre').on(t.sociedadId, sql`lower(${t.nombre})`)],
);

export const facturasCompra = pgTable(
  'facturas_compra',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    proveedorId: uuid('proveedor_id').notNull().references(() => proveedores.id),
    tipo: varchar('tipo', { length: 2 }).notNull(), // FC, NC, ND
    letra: varchar('letra', { length: 1 }),
    numero: text('numero').notNull(),
    fecha: date('fecha').notNull(),
    vencimiento: date('vencimiento'),
    moneda: varchar('moneda', { length: 3 }).notNull().references(() => monedas.codigo),
    tipoCambio: numeric('tipo_cambio', { precision: 18, scale: 6 }).notNull().default('1'),
    neto: numeric('neto', { precision: 18, scale: 2 }).notNull(),
    iva: numeric('iva', { precision: 18, scale: 2 }).notNull().default('0'),
    percepcionIva: numeric('percepcion_iva', { precision: 18, scale: 2 }).notNull().default('0'),
    percepcionIibb: numeric('percepcion_iibb', { precision: 18, scale: 2 }).notNull().default('0'),
    noGravado: numeric('no_gravado', { precision: 18, scale: 2 }).notNull().default('0'),
    total: numeric('total', { precision: 18, scale: 2 }).notNull(),
    totalLocal: numeric('total_local', { precision: 18, scale: 2 }).notNull(),
    cuentaGastoId: uuid('cuenta_gasto_id').references(() => cuentas.id),
    detalle: text('detalle'),
    aplicaA: uuid('aplica_a'),
    /** Período del libro IVA (la "Fecha DDJJ" de APPLYSYS); si no se carga, es la fecha de la factura. */
    fechaDdjj: date('fecha_ddjj'),
    /** Copiado de APPLYSYS (2026): ya está en el diario copiado, no genera asiento. */
    historico: boolean('historico').notNull().default(false),
    anulado: boolean('anulado').notNull().default(false),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('facturas_compra_numero').on(t.proveedorId, t.tipo, t.letra, t.numero), index('facturas_compra_fecha').on(t.sociedadId, t.fecha)],
);

/** Líneas de una factura de compra: cuenta contable, tratamiento de IVA, alícuota, importe e IVA (como en APPLYSYS). */
export const facturasCompraLineas = pgTable(
  'facturas_compra_lineas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facturaId: uuid('factura_id').notNull().references(() => facturasCompra.id, { onDelete: 'cascade' }),
    orden: integer('orden').notNull(),
    cuentaId: uuid('cuenta_id').notNull().references(() => cuentas.id),
    tipoIva: text('tipo_iva').notNull(), // gravado, exento, no_gravado
    alicuota: numeric('alicuota', { precision: 5, scale: 2 }).notNull().default('0'),
    importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
    iva: numeric('iva', { precision: 18, scale: 2 }).notNull().default('0'),
    departamento: text('departamento'),
    comentario: text('comentario'),
    ...trazabilidad,
  },
  (t) => [index('facturas_compra_lineas_factura').on(t.facturaId)],
);

/** Percepciones sufridas en una factura de compra: IIBB por provincia e IVA. */
export const facturasCompraPercepciones = pgTable(
  'facturas_compra_percepciones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    facturaId: uuid('factura_id').notNull().references(() => facturasCompra.id, { onDelete: 'cascade' }),
    tipo: text('tipo').notNull(), // iibb, iva
    jurisdiccion: text('jurisdiccion'),
    importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
    ...trazabilidad,
  },
  (t) => [index('facturas_compra_percepciones_factura').on(t.facturaId)],
);

/** Orden de pago: lo transferido más las retenciones que practicamos (se depositan en SICORE). */
export const pagos = pgTable('pagos', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
  proveedorId: uuid('proveedor_id').notNull().references(() => proveedores.id),
  numero: text('numero'),
  fecha: date('fecha').notNull(),
  cuentaTesoreriaId: uuid('cuenta_tesoreria_id').references(() => cuentasTesoreria.id),
  pagado: numeric('pagado', { precision: 18, scale: 2 }).notNull(),
  retGanancias: numeric('ret_ganancias', { precision: 18, scale: 2 }).notNull().default('0'),
  retIva: numeric('ret_iva', { precision: 18, scale: 2 }).notNull().default('0'),
  retIibb: numeric('ret_iibb', { precision: 18, scale: 2 }).notNull().default('0'),
  retSuss: numeric('ret_suss', { precision: 18, scale: 2 }).notNull().default('0'),
  observaciones: text('observaciones'),
  /** Régimen y base con que se calculó la retención de Ganancias (para el certificado y SICORE). */
  regimenGanancias: integer('regimen_ganancias'),
  baseGanancias: numeric('base_ganancias', { precision: 18, scale: 2 }),
  calculoGanancias: jsonb('calculo_ganancias'),
  /** Copiado de APPLYSYS (2026): ya está en el diario copiado, no genera asiento. */
  historico: boolean('historico').notNull().default(false),
  anulado: boolean('anulado').notNull().default(false),
  ...trazabilidad,
});

/**
 * Formas de pago de una orden de pago, como en APPLYSYS: transferencias, cheques propios,
 * cheques de terceros y efectivo, cada una de una cuenta de tesorería.
 */
export const pagosMedios = pgTable('pagos_medios', {
  id: uuid('id').primaryKey().defaultRandom(),
  pagoId: uuid('pago_id').notNull().references(() => pagos.id),
  forma: text('forma').notNull(), // transferencia, cheque_propio, cheque_tercero, efectivo
  cuentaTesoreriaId: uuid('cuenta_tesoreria_id').notNull().references(() => cuentasTesoreria.id),
  importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
  acreditacion: date('acreditacion'),
  numeroCheque: text('numero_cheque'),
  comentario: text('comentario'),
  ...trazabilidad,
});

export const pagosAplicaciones = pgTable('pagos_aplicaciones', {
  id: uuid('id').primaryKey().defaultRandom(),
  pagoId: uuid('pago_id').notNull().references(() => pagos.id),
  facturaCompraId: uuid('factura_compra_id').notNull().references(() => facturasCompra.id),
  importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
  ...trazabilidad,
});

// ───────────────────────── Fondos de inversión y cheques ─────────────────────────

export const fondos = pgTable('fondos', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
  nombre: text('nombre').notNull(),
  administradora: text('administradora'),
  moneda: varchar('moneda', { length: 3 }).notNull().default('ARS').references(() => monedas.codigo),
  /** Cuenta de tesorería que refleja el fondo (tipo inversión), si se lleva. */
  cuentaTesoreriaId: uuid('cuenta_tesoreria_id').references(() => cuentasTesoreria.id),
  activo: boolean('activo').notNull().default(true),
  ...trazabilidad,
});

export const fondosOperaciones = pgTable('fondos_operaciones', {
  id: uuid('id').primaryKey().defaultRandom(),
  fondoId: uuid('fondo_id').notNull().references(() => fondos.id),
  tipo: text('tipo').notNull(), // suscripcion, rescate
  fecha: date('fecha').notNull(),
  importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
  cuotapartes: numeric('cuotapartes', { precision: 20, scale: 6 }).notNull(),
  /** Banco de donde sale (suscripción) o adonde entra (rescate). */
  cuentaBancoId: uuid('cuenta_banco_id').references(() => cuentasTesoreria.id),
  nota: text('nota'),
  anulado: boolean('anulado').notNull().default(false),
  ...trazabilidad,
});

export const fondosValores = pgTable(
  'fondos_valores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fondoId: uuid('fondo_id').notNull().references(() => fondos.id),
    fecha: date('fecha').notNull(),
    valorCuotaparte: numeric('valor_cuotaparte', { precision: 20, scale: 6 }).notNull(),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('fondos_valores_fecha').on(t.fondoId, t.fecha)],
);

export const cheques = pgTable(
  'cheques',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    tipo: text('tipo').notNull(), // recibido, emitido
    formato: text('formato').notNull().default('echeq'), // fisico, echeq
    numero: text('numero').notNull(),
    banco: text('banco'),
    librador: text('librador'),
    cuitLibrador: text('cuit_librador'),
    beneficiario: text('beneficiario'),
    importe: numeric('importe', { precision: 18, scale: 2 }).notNull(),
    fechaEmision: date('fecha_emision').notNull(),
    fechaPago: date('fecha_pago').notNull(),
    clienteId: uuid('cliente_id').references(() => clientes.id),
    proveedorId: uuid('proveedor_id').references(() => proveedores.id),
    estado: text('estado').notNull(),
    /** Banco donde se depositó (recibido) o contra el que se emitió (emitido). */
    cuentaTesoreriaId: uuid('cuenta_tesoreria_id').references(() => cuentasTesoreria.id),
    fechaDeposito: date('fecha_deposito'),
    endosadoA: text('endosado_a'),
    nota: text('nota'),
    ...trazabilidad,
  },
  (t) => [index('cheques_pago').on(t.sociedadId, t.fechaPago)],
);

// ───────────────────────── Retención de Ganancias (RG 830) ─────────────────────────

/** Anexo VIII de la RG 830: alícuotas y montos no sujetos por código de régimen, con su vigencia. */
export const regimenesGanancias = pgTable(
  'regimenes_ganancias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codigo: integer('codigo').notNull(),
    concepto: text('concepto').notNull(),
    /** null = se aplica la escala indicada en "escala". */
    alicuotaInscripto: numeric('alicuota_inscripto', { precision: 7, scale: 4 }),
    escala: text('escala'), // general, profesionales
    alicuotaNoInscripto: numeric('alicuota_no_inscripto', { precision: 7, scale: 4 }).notNull(),
    minimoNoSujeto: numeric('minimo_no_sujeto', { precision: 18, scale: 2 }).notNull().default('0'),
    retencionMinimaInscripto: numeric('retencion_minima_inscripto', { precision: 18, scale: 2 }).notNull().default('240'),
    retencionMinimaNoInscripto: numeric('retencion_minima_no_inscripto', { precision: 18, scale: 2 }).notNull().default('240'),
    vigenteDesde: date('vigente_desde').notNull(),
    fuente: text('fuente').notNull(),
    /** Solo los verificados contra el anexo oficial se usan para calcular. */
    verificado: boolean('verificado').notNull().default(false),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('regimenes_ganancias_vigencia').on(t.codigo, t.concepto, t.vigenteDesde)],
);

export const escalasGanancias = pgTable(
  'escalas_ganancias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    escala: text('escala').notNull(),
    vigenteDesde: date('vigente_desde').notNull(),
    desde: numeric('desde', { precision: 18, scale: 2 }).notNull(),
    hasta: numeric('hasta', { precision: 18, scale: 2 }),
    fijo: numeric('fijo', { precision: 18, scale: 2 }).notNull(),
    porcentaje: numeric('porcentaje', { precision: 7, scale: 4 }).notNull(),
    fuente: text('fuente').notNull(),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('escalas_ganancias_tramo').on(t.escala, t.vigenteDesde, t.desde)],
);

// ───────────────────────── Recursos humanos ─────────────────────────

export const empleados = pgTable(
  'empleados',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    nombre: text('nombre').notNull(), // como figura en el recibo: APELLIDO NOMBRE
    cuil: text('cuil'),
    fechaIngreso: date('fecha_ingreso').notNull(),
    fechaEgreso: date('fecha_egreso'),
    puesto: text('puesto'),
    area: text('area'),
    modalidad: text('modalidad').notNull().default('dependencia'), // dependencia, autonomo, exterior
    convenio: text('convenio'),
    categoria: text('categoria'),
    email: text('email'),
    cbu: text('cbu'),
    obraSocial: text('obra_social'),
    notas: text('notas'),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('empleados_sociedad_nombre').on(t.sociedadId, sql`lower(${t.nombre})`)],
);

/** Sueldo bruto con vigencia. Solo lo ven quienes tienen el permiso rrhh:ver_sueldos. */
export const sueldos = pgTable(
  'sueldos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empleadoId: uuid('empleado_id').notNull().references(() => empleados.id),
    vigenteDesde: date('vigente_desde').notNull(),
    bruto: numeric('bruto', { precision: 18, scale: 2 }).notNull(),
    moneda: varchar('moneda', { length: 3 }).notNull().default('ARS').references(() => monedas.codigo),
    motivo: text('motivo'),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('sueldos_vigencia').on(t.empleadoId, t.vigenteDesde)],
);

export const licencias = pgTable(
  'licencias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empleadoId: uuid('empleado_id').notNull().references(() => empleados.id),
    tipo: text('tipo').notNull(), // vacaciones, enfermedad, estudio, maternidad, paternidad, matrimonio, fallecimiento, sin_goce, otra
    desde: date('desde').notNull(),
    hasta: date('hasta').notNull(),
    /** Para vacaciones: año al que corresponden. */
    anio: integer('anio'),
    estado: text('estado').notNull().default('solicitada'), // solicitada, aprobada, rechazada
    nota: text('nota'),
    ...trazabilidad,
  },
  (t) => [index('licencias_empleado').on(t.empleadoId, t.desde)],
);

/** Novedades del mes que el estudio contable necesita para liquidar. */
export const novedades = pgTable(
  'novedades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empleadoId: uuid('empleado_id').notNull().references(() => empleados.id),
    periodo: varchar('periodo', { length: 7 }).notNull(), // AAAA-MM
    diasTrabajados: integer('dias_trabajados'),
    horasExtra50: numeric('horas_extra_50', { precision: 8, scale: 2 }).notNull().default('0'),
    horasExtra100: numeric('horas_extra_100', { precision: 8, scale: 2 }).notNull().default('0'),
    ausencias: integer('ausencias').notNull().default(0),
    adelantos: numeric('adelantos', { precision: 18, scale: 2 }).notNull().default('0'),
    bonos: numeric('bonos', { precision: 18, scale: 2 }).notNull().default('0'),
    comisiones: numeric('comisiones', { precision: 18, scale: 2 }).notNull().default('0'),
    observaciones: text('observaciones'),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('novedades_periodo').on(t.empleadoId, t.periodo)],
);

export const cierresNovedades = pgTable(
  'cierres_novedades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    periodo: varchar('periodo', { length: 7 }).notNull(),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('cierres_novedades_periodo').on(t.sociedadId, t.periodo)],
);

// ───────────────────────── Proyectos y horas ─────────────────────────

/** Unidades de negocio: Automation, Data Analytics, Power Platforms... */
export const unidadesNegocio = pgTable(
  'unidades_negocio',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nombre: text('nombre').notNull(),
    sigla: text('sigla'), // AA, DA, PP
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('unidades_negocio_nombre').on(sql`lower(${t.nombre})`)],
);

export const proyectos = pgTable(
  'proyectos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    codigo: text('codigo').notNull(), // "Claro - DA - SmartWifi"
    tipo: text('tipo').notNull().default('cliente'), // cliente, id (investigación y desarrollo), estructura
    clienteId: uuid('cliente_id').references(() => clientes.id),
    /** Servicio de ventas que factura este proyecto (para el margen real). */
    servicioId: uuid('servicio_id').references(() => servicios.id),
    unidadNegocioId: uuid('unidad_negocio_id').references(() => unidadesNegocio.id),
    detalle: text('detalle'),
    pais: text('pais'),
    modalidad: text('modalidad'), // Delivery continuo, Proyecto cerrado, Bolsa de horas
    inicio: date('inicio'),
    fin: date('fin'),
    horasMensuales: numeric('horas_mensuales', { precision: 10, scale: 2 }),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('proyectos_codigo').on(t.sociedadId, sql`lower(${t.codigo})`)],
);

/** Horas contratadas de un proyecto en un mes (si varían respecto de las mensuales). */
export const horasContratadas = pgTable(
  'horas_contratadas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    proyectoId: uuid('proyecto_id').notNull().references(() => proyectos.id),
    periodo: date('periodo').notNull(),
    horas: numeric('horas', { precision: 10, scale: 2 }).notNull(),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('horas_contratadas_periodo').on(t.proyectoId, t.periodo)],
);

/** Capacidad planificada de cada persona por mes, unidad de negocio y tipo de trabajo. */
export const capacidad = pgTable(
  'capacidad',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empleadoId: uuid('empleado_id').notNull().references(() => empleados.id),
    periodo: date('periodo').notNull(),
    unidadNegocioId: uuid('unidad_negocio_id').references(() => unidadesNegocio.id),
    tipo: text('tipo').notNull().default('cliente'),
    horas: numeric('horas', { precision: 10, scale: 2 }).notNull(),
    ...trazabilidad,
  },
  (t) => [index('capacidad_periodo').on(t.periodo)],
);

/** Horas entregadas (imputadas) por persona, proyecto y mes. */
export const horasImputadas = pgTable(
  'horas_imputadas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empleadoId: uuid('empleado_id').notNull().references(() => empleados.id),
    proyectoId: uuid('proyecto_id').notNull().references(() => proyectos.id),
    periodo: date('periodo').notNull(),
    horas: numeric('horas', { precision: 10, scale: 2 }).notNull(),
    nota: text('nota'),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('horas_imputadas_unica').on(t.empleadoId, t.proyectoId, t.periodo), index('horas_imputadas_periodo').on(t.periodo)],
);

// ───────────────────────── Comercial ─────────────────────────

/** Matriz salarial para cotizar: costo hora por perfil (hoja HH Eng). */
export const perfilesCosto = pgTable(
  'perfiles_costo',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nombre: text('nombre').notNull(), // Consultor Senior, PMO, Devops Jr...
    salario: numeric('salario', { precision: 18, scale: 2 }).notNull(), // salario ajustado mensual (moneda local)
    porcentajeCostoCompania: numeric('porcentaje_costo_compania', { precision: 7, scale: 4 }).notNull().default('0.5'),
    adicionalRRHH: numeric('adicional_rrhh', { precision: 18, scale: 2 }).notNull().default('0'),
    horasMes: numeric('horas_mes', { precision: 10, scale: 2 }).notNull().default('151.8'),
    moneda: varchar('moneda', { length: 3 }).notNull().default('ARS').references(() => monedas.codigo),
    vigenteDesde: date('vigente_desde').notNull(),
    activo: boolean('activo').notNull().default(true),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('perfiles_costo_vigencia').on(sql`lower(${t.nombre})`, t.vigenteDesde)],
);

export const oportunidades = pgTable(
  'oportunidades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    clienteId: uuid('cliente_id').references(() => clientes.id),
    prospecto: text('prospecto'), // si todavía no es cliente
    nombre: text('nombre').notNull(),
    unidadNegocioId: uuid('unidad_negocio_id').references(() => unidadesNegocio.id),
    etapa: text('etapa').notNull().default('prospecto'), // prospecto, calificada, propuesta, negociacion, ganada, perdida
    probabilidad: numeric('probabilidad', { precision: 5, scale: 4 }),
    moneda: varchar('moneda', { length: 3 }).notNull().default('USD').references(() => monedas.codigo),
    montoMensual: numeric('monto_mensual', { precision: 18, scale: 2 }),
    meses: integer('meses'),
    montoUnico: numeric('monto_unico', { precision: 18, scale: 2 }),
    fechaCierre: date('fecha_cierre'),
    inicioEstimado: date('inicio_estimado'),
    responsableId: uuid('responsable_id').references(() => usuarios.id),
    referenciaCrm: text('referencia_crm'),
    motivoPerdida: text('motivo_perdida'),
    notas: text('notas'),
    ...trazabilidad,
  },
  (t) => [index('oportunidades_etapa').on(t.sociedadId, t.etapa)],
);

/** Propuesta (versión de cotización) de una oportunidad, con su EERR del deal. */
export const propuestas = pgTable(
  'propuestas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    oportunidadId: uuid('oportunidad_id').notNull().references(() => oportunidades.id),
    version: integer('version').notNull(),
    estado: text('estado').notNull().default('borrador'), // borrador, enviada, aceptada, rechazada
    moneda: varchar('moneda', { length: 3 }).notNull().default('USD').references(() => monedas.codigo),
    tipoCambio: numeric('tipo_cambio', { precision: 18, scale: 6 }).notNull().default('1'),
    margenObjetivo: numeric('margen_objetivo', { precision: 5, scale: 4 }).notNull().default('0.55'),
    notas: text('notas'),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('propuestas_version').on(t.oportunidadId, t.version)],
);

export const propuestasLineas = pgTable('propuestas_lineas', {
  id: uuid('id').primaryKey().defaultRandom(),
  propuestaId: uuid('propuesta_id').notNull().references(() => propuestas.id),
  orden: integer('orden').notNull(),
  tipo: text('tipo').notNull().default('servicios'), // servicios, suscripcion, managed, producto
  descripcion: text('descripcion').notNull(),
  perfilId: uuid('perfil_id').references(() => perfilesCosto.id),
  cantidad: numeric('cantidad', { precision: 10, scale: 2 }).notNull().default('1'),
  horas: numeric('horas', { precision: 10, scale: 2 }),
  costoUnitario: numeric('costo_unitario', { precision: 18, scale: 4 }), // en la moneda de la propuesta
  precioUnitario: numeric('precio_unitario', { precision: 18, scale: 4 }),
  ...trazabilidad,
});

// ───────────────────────── Contabilidad del ERP (APPLYSYS) ─────────────────────────

/** Plan de cuentas del ERP y cómo se agrupa cada cuenta en el estado de resultados. */
export const erpCuentas = pgTable(
  'erp_cuentas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    codigo: text('codigo').notNull(),
    descripcion: text('descripcion').notNull(),
    tipo: text('tipo').notNull(), // activo, pasivo, patrimonio, ingreso, egreso
    categoria: text('categoria'),
    subcategoria: text('subcategoria'),
    orden: integer('orden').notNull().default(100),
    ...trazabilidad,
  },
  (t) => [uniqueIndex('erp_cuentas_codigo').on(t.sociedadId, t.codigo)],
);

/** Líneas del libro diario exportado del ERP. Cada importación reemplaza el rango de fechas del archivo. */
export const erpLineas = pgTable(
  'erp_lineas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    fecha: date('fecha').notNull(),
    asiento: integer('asiento').notNull(),
    cuentaCodigo: text('cuenta_codigo').notNull(),
    debe: numeric('debe', { precision: 18, scale: 2 }).notNull().default('0'),
    haber: numeric('haber', { precision: 18, scale: 2 }).notNull().default('0'),
    tipo: text('tipo'),
    concepto: text('concepto'),
    comprobante: text('comprobante'),
    numero: text('numero'),
    departamento: text('departamento'),
    razonSocial: text('razon_social'),
    importacionId: uuid('importacion_id').notNull(),
    creadoEl: timestamp('creado_el', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('erp_lineas_fecha').on(t.sociedadId, t.fecha), index('erp_lineas_cuenta').on(t.sociedadId, t.cuentaCodigo)],
);

/** Libros IVA Ventas y Compras exportados del ERP. */
export const erpIva = pgTable(
  'erp_iva',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
    libro: text('libro').notNull(), // ventas, compras
    fecha: date('fecha').notNull(),
    comprobante: text('comprobante'),
    letra: text('letra'),
    numero: text('numero'),
    razonSocial: text('razon_social'),
    condicionIva: text('condicion_iva'),
    cuit: text('cuit'),
    gravado: numeric('gravado', { precision: 18, scale: 2 }).notNull().default('0'),
    noGravado: numeric('no_gravado', { precision: 18, scale: 2 }).notNull().default('0'),
    iva: numeric('iva', { precision: 18, scale: 2 }).notNull().default('0'),
    retIva: numeric('ret_iva', { precision: 18, scale: 2 }).notNull().default('0'),
    percIva: numeric('perc_iva', { precision: 18, scale: 2 }).notNull().default('0'),
    otros: numeric('otros', { precision: 18, scale: 2 }).notNull().default('0'),
    total: numeric('total', { precision: 18, scale: 2 }).notNull().default('0'),
    importacionId: uuid('importacion_id').notNull(),
    creadoEl: timestamp('creado_el', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('erp_iva_fecha').on(t.sociedadId, t.libro, t.fecha)],
);

/** Registro de cada archivo importado del ERP (quién, cuándo, qué rango). */
export const erpImportaciones = pgTable('erp_importaciones', {
  id: uuid('id').primaryKey().defaultRandom(),
  sociedadId: uuid('sociedad_id').notNull().references(() => sociedades.id),
  tipo: text('tipo').notNull(), // diario, iva_ventas, iva_compras
  archivo: text('archivo'),
  desde: date('desde').notNull(),
  hasta: date('hasta').notNull(),
  filas: integer('filas').notNull(),
  totalDebe: numeric('total_debe', { precision: 18, scale: 2 }),
  totalHaber: numeric('total_haber', { precision: 18, scale: 2 }),
  ...trazabilidad,
});

// ───────────────────────── Inicio personal ─────────────────────────

/** Pendientes que cada usuario anota para sí mismo, con prioridad. */
export const pendientes = pgTable(
  'pendientes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id),
    texto: text('texto').notNull(),
    prioridad: text('prioridad').notNull().default('media'), // alta, media, baja
    vence: date('vence'),
    hecho: boolean('hecho').notNull().default(false),
    hechoEl: ts('hecho_el'),
    ...trazabilidad,
  },
  (t) => [index('pendientes_usuario').on(t.usuarioId)],
);

/** Cuántas veces entró cada usuario a cada pantalla, para mostrarle primero las que más usa. */
export const usoAplicaciones = pgTable(
  'uso_aplicaciones',
  {
    usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id),
    aplicacion: text('aplicacion').notNull(),
    visitas: integer('visitas').notNull().default(0),
    ultimaVez: ts('ultima_vez').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uso_aplicaciones_usuario_app').on(t.usuarioId, t.aplicacion)],
);
