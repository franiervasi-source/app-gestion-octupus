/**
 * Datos iniciales: monedas, tipos de cotización, sociedades, roles y el primer administrador.
 * Es idempotente: se puede correr de nuevo sin duplicar nada.
 * Uso: SEED_ADMIN_EMAIL=persona@empresa.com pnpm db:seed
 * La clave temporal del administrador se muestra una sola vez en la consola.
 */
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { claveTemporal } from '../comun/cifrado';
import { TODOS_LOS_PERMISOS } from '../comun/permisos';
import { hashClave } from '../modulos/plataforma/auth/auth.service';
import * as e from './esquema';

const ver = (m: string) => `${m}:ver`;
const todo = (m: string) => [`${m}:ver`, `${m}:editar`, `${m}:aprobar`, `${m}:exportar`];
const negocio = ['gestion', 'ventas', 'contratos', 'caja', 'compras', 'comercial', 'proyectos', 'rrhh', 'maestros'];
const plataformaVer = ['plataforma:usuarios_ver', 'plataforma:roles_ver', 'plataforma:sociedades_ver', 'plataforma:tipo_cambio_ver', 'plataforma:auditoria_ver'];

export const ROLES_INICIALES: { nombre: string; descripcion: string; permisos: string[] }[] = [
  { nombre: 'Administrador', descripcion: 'Acceso total, incluida la administración de usuarios', permisos: TODOS_LOS_PERMISOS },
  {
    nombre: 'Dirección',
    descripcion: 'Ve y exporta todo, aprueba cierres y ve sueldos',
    permisos: [...negocio.flatMap((m) => [ver(m), `${m}:exportar`]), 'gestion:aprobar', 'rrhh:ver_sueldos', 'asistente:ver', ...plataformaVer],
  },
  { nombre: 'Accionista', descripcion: 'Vista de accionistas y reportes de gestión', permisos: ['gestion:ver', 'gestion:exportar', 'asistente:ver'] },
  {
    nombre: 'Finanzas',
    descripcion: 'Caja, bancos, compras, facturación y cobranzas',
    permisos: [...todo('caja'), ...todo('compras'), ...todo('ventas'), ...todo('contratos'), ver('gestion'), 'gestion:exportar', ver('maestros'), 'maestros:editar', 'plataforma:tipo_cambio_ver', 'plataforma:tipo_cambio_editar', 'plataforma:sociedades_ver', 'asistente:ver'],
  },
  { nombre: 'Comercial', descripcion: 'Oportunidades, cotizaciones y órdenes de compra', permisos: [...todo('comercial'), ...todo('contratos'), ver('ventas'), ver('proyectos'), ver('maestros'), 'asistente:ver'] },
  { nombre: 'Operaciones', descripcion: 'Proyectos, asignaciones e imputación de horas', permisos: [...todo('proyectos'), ver('contratos'), ver('comercial'), 'asistente:ver'] },
  { nombre: 'RRHH', descripcion: 'Legajos, licencias y liquidaciones, con sueldos', permisos: [...todo('rrhh'), 'rrhh:ver_sueldos', ver('proyectos'), 'asistente:ver'] },
  { nombre: 'Solo lectura', descripcion: 'Ve todos los módulos de negocio, sin sueldos', permisos: [...negocio.map(ver), 'asistente:ver'] },
];

export async function sembrar(url: string, adminEmail?: string): Promise<{ claveAdmin?: string }> {
  const pool = new Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool, { schema: e });
  try {
    await db.insert(e.monedas).values([
      { codigo: 'ARS', nombre: 'Peso argentino', simbolo: '$' },
      { codigo: 'USD', nombre: 'Dólar estadounidense', simbolo: 'US$' },
      { codigo: 'MXN', nombre: 'Peso mexicano', simbolo: 'MX$' },
      { codigo: 'COP', nombre: 'Peso colombiano', simbolo: 'COL$' },
    ]).onConflictDoNothing();
    await db.insert(e.tiposCotizacion).values([
      { codigo: 'BNA_VENDEDOR', nombre: 'BNA billete vendedor', descripcion: 'Banco Nación, billete, venta' },
      { codigo: 'BNA_COMPRADOR', nombre: 'BNA billete comprador', descripcion: 'Banco Nación, billete, compra' },
      { codigo: 'CCL', nombre: 'Contado con liquidación', descripcion: 'Dólar CCL' },
      { codigo: 'DOF', nombre: 'DOF (México)', descripcion: 'Tipo de cambio FIX publicado en el Diario Oficial de la Federación' },
      { codigo: 'GESTION', nombre: 'TC de gestión', descripcion: 'Tipo de cambio que usa la empresa para los reportes de gestión' },
    ]).onConflictDoNothing();
    await db.insert(e.sociedades).values([
      { codigo: 'PZQ-AR', razonSocial: 'Pizquiz Solution S.A.', nombreCorto: 'Pizquiz (AR)', pais: 'AR', identificacionFiscal: '30-71207160-1', monedaFuncional: 'ARS' },
      { codigo: 'OCT-MX', razonSocial: 'Octupus Cloud SA de CV', nombreCorto: 'Octupus (MX)', pais: 'MX', monedaFuncional: 'MXN' },
    ]).onConflictDoNothing();

    for (const r of ROLES_INICIALES) {
      let [rol] = await db.select().from(e.roles).where(eq(e.roles.nombre, r.nombre));
      if (!rol) [rol] = await db.insert(e.roles).values({ nombre: r.nombre, descripcion: r.descripcion, esSistema: true }).returning();
      await db.insert(e.rolesPermisos).values(r.permisos.map((p) => ({ rolId: rol.id, permiso: p }))).onConflictDoNothing();
    }

    if (!adminEmail) return {};
    const email = adminEmail.trim().toLowerCase();
    const [existe] = await db.select().from(e.usuarios).where(eq(e.usuarios.email, email));
    if (existe) return {};
    const clave = claveTemporal();
    const [u] = await db.insert(e.usuarios).values({ email, nombre: 'Administrador', hashClave: await hashClave(clave), debeCambiarClave: true }).returning();
    const [admin] = await db.select().from(e.roles).where(eq(e.roles.nombre, 'Administrador'));
    await db.insert(e.asignacionesRol).values({ usuarioId: u.id, rolId: admin.id, sociedadId: null });
    return { claveAdmin: clave };
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL');
  sembrar(url, process.env.SEED_ADMIN_EMAIL)
    .then(({ claveAdmin }) => {
      console.log('Datos iniciales cargados.');
      if (claveAdmin) console.log(`Administrador ${process.env.SEED_ADMIN_EMAIL} creado. Clave temporal (se muestra una sola vez): ${claveAdmin}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
