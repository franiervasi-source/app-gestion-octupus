/**
 * Infraestructura de la app, en una sola cuenta de AWS (sin AWS Organizations, para no perder los créditos).
 * Orden de despliegue: docs/runbooks/despliegue.md. Costos: docs/runbooks/costos.md.
 *
 *   cdk deploy Octupus-Global Octupus-Respaldo
 *   cdk deploy Octupus-Desarrollo
 *   cdk deploy Octupus-Produccion
 *   cdk deploy Octupus-Recuperacion   ← solo si cae la región principal (docs/runbooks/recuperacion.md)
 */
import { App } from 'aws-cdk-lib';
import { GlobalStack } from '../lib/global-stack';
import { RegionStack } from '../lib/region-stack';
import { RespaldoStack } from '../lib/respaldo-stack';

const app = new App();
const ctx = (k: string) => app.node.tryGetContext(k) as string | undefined;
const cuenta = process.env.CDK_DEFAULT_ACCOUNT;
const principal = ctx('regionPrimaria') ?? 'us-east-1';
const respaldo = ctx('regionSecundaria') ?? 'us-east-2';
const dominio = ctx('dominio') ?? 'gestion.octupuscloud.com';
const ecrUri = (region: string) => `${cuenta ?? '000000000000'}.dkr.ecr.${region}.amazonaws.com/octupus-app`;

const global = new GlobalStack(app, 'Octupus-Global', {
  env: { account: cuenta, region: principal },
  repoGithub: ctx('repoGithub') ?? 'franiervasi-source/app-gestion-octupus',
  zonaHospedada: ctx('zonaHospedada') ?? 'octupuscloud.com',
  dominio,
  regionRespaldo: respaldo,
  ipProduccion: ctx('ipProduccion'),
  emailAlertas: ctx('emailAlertas'),
});
const resp = new RespaldoStack(app, 'Octupus-Respaldo', { env: { account: cuenta, region: respaldo }, entorno: 'produccion' });

new RegionStack(app, 'Octupus-Desarrollo', { env: { account: cuenta, region: principal }, entorno: 'desarrollo', modo: 'desarrollo', dominio: `dev.${dominio}`, ecrUri: ecrUri(principal) }).addDependency(global);

const prod = new RegionStack(app, 'Octupus-Produccion', { env: { account: cuenta, region: principal }, entorno: 'produccion', modo: 'produccion', dominio, ecrUri: ecrUri(principal), regionRespaldo: respaldo });
prod.addDependency(global);
prod.addDependency(resp);

new RegionStack(app, 'Octupus-Recuperacion', {
  env: { account: cuenta, region: respaldo },
  entorno: 'produccion',
  modo: 'recuperacion',
  dominio,
  ecrUri: ecrUri(respaldo),
  arnRespaldos: ctx('arnRespaldos') ?? 'PENDIENTE-output-ArnRespaldosCopiados',
  arnSecretoDb: ctx('arnSecretoDb') ?? 'PENDIENTE-output-ArnSecretoBase',
});
