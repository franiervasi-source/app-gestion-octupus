/**
 * Infraestructura de la app. Ver docs/runbooks/despliegue.md para el orden de despliegue.
 *   cdk deploy Octupus-Global
 *   cdk deploy Octupus-Desarrollo
 *   cdk deploy Octupus-Produccion-Primaria Octupus-Produccion-Secundaria
 */
import { App } from 'aws-cdk-lib';
import { GlobalStack } from '../lib/global-stack';
import { RegionStack } from '../lib/region-stack';

const app = new App();
const ctx = (k: string) => app.node.tryGetContext(k) as string | undefined;
const cuenta = process.env.CDK_DEFAULT_ACCOUNT;
const primaria = ctx('regionPrimaria') ?? 'us-east-1';
const secundaria = ctx('regionSecundaria') ?? 'us-east-2';
const dominio = ctx('dominio') ?? 'gestion.octupuscloud.com';

const global = new GlobalStack(app, 'Octupus-Global', {
  env: { account: cuenta, region: primaria },
  repoGithub: ctx('repoGithub') ?? 'franiervasi-source/app-gestion-octupus',
  zonaHospedada: ctx('zonaHospedada') ?? 'octupuscloud.com',
  dominio,
  ipPrimaria: ctx('ipPrimaria'),
  ipSecundaria: ctx('ipSecundaria'),
  regionSecundaria: secundaria,
});
const ecrUri = (region: string) => `${cuenta ?? '000000000000'}.dkr.ecr.${region}.amazonaws.com/octupus-app`;

new RegionStack(app, 'Octupus-Desarrollo', { env: { account: cuenta, region: primaria }, entorno: 'desarrollo', rol: 'primaria', dominio: `dev.${dominio}`, ecrUri: ecrUri(primaria) }).addDependency(global);

const bucketSecundario = `octupus-produccion-archivos-${cuenta ?? '000000000000'}-${secundaria}`;
const prodPrimaria = new RegionStack(app, 'Octupus-Produccion-Primaria', { env: { account: cuenta, region: primaria }, entorno: 'produccion', rol: 'primaria', dominio, ecrUri: ecrUri(primaria), bucketReplica: bucketSecundario });
prodPrimaria.addDependency(global);
const prodSecundaria = new RegionStack(app, 'Octupus-Produccion-Secundaria', {
  env: { account: cuenta, region: secundaria },
  entorno: 'produccion',
  rol: 'secundaria',
  dominio,
  ecrUri: ecrUri(secundaria),
  arnDbPrimaria: ctx('arnDbPrimaria') ?? `arn:aws:rds:${primaria}:${cuenta ?? '000000000000'}:db:octupus-produccion`,
  arnSecretoDb: ctx('arnSecretoDb') ?? 'PENDIENTE-ver-output-ArnSecretoBase',
});
prodSecundaria.addDependency(prodPrimaria);
