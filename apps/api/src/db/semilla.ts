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
import { ESCALAS_RG830, REGIMENES_RG830 } from '../modulos/compras/rg830';
import { AUTOMATICAS_AR, esImputable, PLAN_BASE_AR, tipoDeCodigo } from '../modulos/contabilidad/plan-base';
import { hashClave } from '../modulos/plataforma/auth/auth.service';
import * as e from './esquema';

const ver = (m: string) => `${m}:ver`;
const todo = (m: string) => [`${m}:ver`, `${m}:editar`, `${m}:aprobar`, `${m}:exportar`];
const negocio = ['gestion', 'ventas', 'contabilidad', 'contratos', 'caja', 'compras', 'comercial', 'proyectos', 'rrhh', 'maestros'];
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
    permisos: [...todo('caja'), ...todo('compras'), ...todo('ventas'), ver('contabilidad'), 'contabilidad:exportar', ...todo('contratos'), ver('gestion'), 'gestion:exportar', ver('maestros'), 'maestros:editar', 'plataforma:tipo_cambio_ver', 'plataforma:tipo_cambio_editar', 'plataforma:sociedades_ver', 'asistente:ver'],
  },
  { nombre: 'Comercial', descripcion: 'Oportunidades, cotizaciones y órdenes de compra', permisos: [...todo('comercial'), ...todo('contratos'), ver('ventas'), ver('proyectos'), ver('maestros'), 'asistente:ver'] },
  { nombre: 'Operaciones', descripcion: 'Proyectos, asignaciones e imputación de horas', permisos: [...todo('proyectos'), ver('contratos'), ver('comercial'), 'asistente:ver'] },
  { nombre: 'RRHH', descripcion: 'Legajos, licencias y liquidaciones, con sueldos', permisos: [...todo('rrhh'), 'rrhh:ver_sueldos', ver('proyectos'), 'asistente:ver'] },
  {
    nombre: 'Estudio contable',
    descripcion: 'Contador externo: asientos, libros, IVA, retenciones y datos para liquidar sueldos',
    permisos: [...todo('contabilidad'), ver('ventas'), 'ventas:exportar', ver('compras'), 'compras:exportar', ver('caja'), 'caja:exportar', ver('rrhh'), 'rrhh:exportar', 'rrhh:ver_sueldos', 'plataforma:tipo_cambio_ver', 'plataforma:sociedades_ver', 'asistente:ver'],
  },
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

    // Plan de cuentas base y cuentas de los asientos automáticos de cada sociedad argentina (no pisa lo que ya exista)
    for (const soc of await db.select().from(e.sociedades).where(eq(e.sociedades.pais, 'AR'))) {
      await db.insert(e.cuentas).values(PLAN_BASE_AR.map((c) => ({ sociedadId: soc.id, codigo: c.codigo, nombre: c.nombre, tipo: tipoDeCodigo(c.codigo), imputable: esImputable(c.codigo, PLAN_BASE_AR), rubroGestion: c.rubro ?? null }))).onConflictDoNothing();
      const plan = await db.select().from(e.cuentas).where(eq(e.cuentas.sociedadId, soc.id));
      const filas = Object.entries(AUTOMATICAS_AR).map(([clave, codigo]) => ({ sociedadId: soc.id, clave, cuentaId: plan.find((c) => c.codigo === codigo)!.id }));
      await db.insert(e.cuentasAutomaticas).values(filas).onConflictDoNothing();
    }

    // Rubros del EERR de gestión (los de clientes se crean al importar movimientos)
    const RUBROS: [string, string[], boolean?][] = [
      ['RRHH', ['Sueldos', 'Sueldos Estructura', 'Salud Laboral', 'AFIP 931', 'Salarios Exterior', 'Despidos / Renuncias', 'Autónomos', 'Merchandising', 'Ventas', 'Transferencias']],
      ['Bancos', ['Comisión Bancaria', 'Mantenimiento cuenta', 'Tarjeta BBVA', 'Tarjeta Galicia', 'Tarjeta AMEX']],
      ['Impuestos', ['Deb. Y Cred.', 'IVA', 'Percepción IVA', 'SICORE', 'Internos', 'IIBB', 'Ganancias', 'Bienes Personales']],
      ['Oficinas', ['Alquiler', 'Expensas', 'Edenor', 'Flow', 'Limpieza', 'Dispenser', 'Librería', 'Computadoras', 'Mudanza']],
      ['Seguros', ['ENACOM']],
      ['Sistemas', ['Applysys', 'Microsoft']],
      ['Ventas', ['Marketing', 'Reintegros', 'Clientes', 'Comisiones terceros']],
      ['Legales / Contables', ['Honorarios Velazquez', 'Abogados', 'Certificación Contable', 'Certificación Marca', 'Consejo Cs. Econ.']],
      ['Gastos', ['Otros gastos']],
      ['Pagos', ['No Gastos'], true],
      ['Transferencias', ['Entre cuentas propias', 'Aportes de accionistas'], true],
    ];
    const ORDEN = ['Ingresos', 'RRHH', 'Bancos', 'Impuestos', 'Oficinas', 'Seguros', 'Sistemas', 'Ventas', 'Legales / Contables', 'Gastos', 'Financieros', 'Pagos', 'Transferencias'];
    await db.insert(e.rubrosGestion).values(RUBROS.flatMap(([categoria, subs, excluir]) => subs.map((subcategoria) => ({ categoria, subcategoria, orden: (ORDEN.indexOf(categoria) + 1) * 10, excluirDelResultado: !!excluir })))).onConflictDoNothing();

    // Bancos y caja de las sociedades argentinas, con su cuenta contable
    for (const soc of await db.select().from(e.sociedades).where(eq(e.sociedades.pais, 'AR'))) {
      const plan = await db.select().from(e.cuentas).where(eq(e.cuentas.sociedadId, soc.id));
      const cc = (codigo: string) => plan.find((c) => c.codigo === codigo)?.id ?? null;
      await db.insert(e.cuentasTesoreria).values([
        { sociedadId: soc.id, nombre: 'BBVA', tipo: 'banco', cuentaContableId: cc('1.1.01.10') },
        { sociedadId: soc.id, nombre: 'Galicia', tipo: 'banco', cuentaContableId: cc('1.1.01.11') },
        { sociedadId: soc.id, nombre: 'Caja', tipo: 'caja', cuentaContableId: cc('1.1.01.01') },
      ]).onConflictDoNothing();
    }

    // RG 830: regímenes y escalas de retención de Ganancias (nuevas vigencias se agregan, no se pisan)
    await db.insert(e.regimenesGanancias).values(REGIMENES_RG830).onConflictDoNothing();
    await db.insert(e.escalasGanancias).values(ESCALAS_RG830.flatMap((x) => x.tramos.map((t) => ({ escala: x.escala, vigenteDesde: x.vigenteDesde, fuente: x.fuente, ...t })))).onConflictDoNothing();

    // Unidades de negocio y matriz salarial para cotizar (hoja HH Eng del Excel de oportunidades)
    await db.insert(e.unidadesNegocio).values([{ nombre: 'Automation', sigla: 'AA' }, { nombre: 'Data Analytics', sigla: 'DA' }, { nombre: 'Power Platforms', sigla: 'PP' }]).onConflictDoNothing();
    await db.insert(e.perfilesCosto).values([
      { nombre: 'Consultor Senior', salario: '7000000', adicionalRRHH: '100000', vigenteDesde: '2026-10-01' },
      { nombre: 'Consultor Semi Senior / Technical Leader', salario: '6000000', adicionalRRHH: '100000', vigenteDesde: '2026-10-01' },
      { nombre: 'PMO', salario: '4000000', adicionalRRHH: '100000', vigenteDesde: '2026-10-01' },
      { nombre: 'Devops Sr', salario: '3800000', adicionalRRHH: '100000', vigenteDesde: '2026-10-01' },
      { nombre: 'Devops Jr', salario: '3000000', adicionalRRHH: '100000', vigenteDesde: '2026-10-01' },
    ]).onConflictDoNothing();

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
