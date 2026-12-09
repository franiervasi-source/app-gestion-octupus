/**
 * Esquema de la base de la app de gestión Octupus (Drizzle ORM).
 * Convenciones: tablas y columnas en snake_case, montos numeric exactos,
 * nada se borra físicamente (se desactiva o se anula) y toda tabla de negocio
 * queda auditada por triggers de PostgreSQL (migración 0001_auditoria.sql).
 * Para cambiar el esquema: editar este archivo y correr `pnpm db:generate`.
 */
import { relations, sql } from 'drizzle-orm';
import { bigserial, boolean, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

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
