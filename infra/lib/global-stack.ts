import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import { Construct } from 'constructs';

export interface GlobalProps extends StackProps {
  repoGithub: string;
  zonaHospedada: string;
  dominio: string;
  /** IPs fijas de los servidores (salen de los outputs de las regiones, después del primer despliegue). */
  ipPrimaria?: string;
  ipSecundaria?: string;
  regionSecundaria: string;
}

/** Lo que es único para toda la cuenta: imágenes Docker, acceso de GitHub y DNS con failover. */
export class GlobalStack extends Stack {
  readonly repositorio: ecr.Repository;

  constructor(scope: Construct, id: string, p: GlobalProps) {
    super(scope, id, p);

    this.repositorio = new ecr.Repository(this, 'Imagenes', {
      repositoryName: 'octupus-app',
      imageScanOnPush: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [{ maxImageCount: 30, description: 'Conserva las últimas 30 versiones' }],
    });
    // Las imágenes se copian a la región secundaria para poder arrancar aunque caiga la primaria.
    new ecr.CfnReplicationConfiguration(this, 'ReplicaImagenes', {
      replicationConfiguration: { rules: [{ destinations: [{ region: p.regionSecundaria, registryId: this.account }] }] },
    });

    // GitHub Actions entra a AWS con OIDC: no hay claves guardadas en GitHub.
    const proveedor = new iam.OpenIdConnectProvider(this, 'GithubOidc', { url: 'https://token.actions.githubusercontent.com', clientIds: ['sts.amazonaws.com'] });
    const rolDespliegue = new iam.Role(this, 'RolDespliegue', {
      roleName: 'octupus-github-despliegue',
      assumedBy: new iam.WebIdentityPrincipal(proveedor.openIdConnectProviderArn, {
        StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
        StringLike: { 'token.actions.githubusercontent.com:sub': [`repo:${p.repoGithub}:ref:refs/heads/main`, `repo:${p.repoGithub}:ref:refs/tags/v*`, `repo:${p.repoGithub}:environment:*`] },
      }),
      maxSessionDuration: Duration.hours(1),
    });
    this.repositorio.grantPullPush(rolDespliegue);
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:PutParameter'], resources: [`arn:aws:ssm:*:${this.account}:parameter/octupus/*/version`] }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:SendCommand'], resources: ['*'], conditions: { StringLike: { 'ssm:resourceTag/App': 'octupus-*' } } }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:SendCommand'], resources: ['arn:aws:ssm:*::document/AWS-RunShellScript'] }));

    // DNS con failover: si la primaria no responde /api/salud, el dominio pasa a la secundaria.
    if (p.ipPrimaria && p.ipSecundaria) {
      const zona = route53.HostedZone.fromLookup(this, 'Zona', { domainName: p.zonaHospedada });
      const chequeo = new route53.CfnHealthCheck(this, 'ChequeoPrimaria', {
        healthCheckConfig: { type: 'HTTPS', fullyQualifiedDomainName: p.dominio, ipAddress: p.ipPrimaria, resourcePath: '/api/salud', port: 443, requestInterval: 30, failureThreshold: 3 },
      });
      new route53.CfnRecordSet(this, 'DnsPrimaria', { hostedZoneId: zona.hostedZoneId, name: p.dominio, type: 'A', ttl: '60', resourceRecords: [p.ipPrimaria], setIdentifier: 'primaria', failover: 'PRIMARY', healthCheckId: chequeo.attrHealthCheckId });
      new route53.CfnRecordSet(this, 'DnsSecundaria', { hostedZoneId: zona.hostedZoneId, name: p.dominio, type: 'A', ttl: '60', resourceRecords: [p.ipSecundaria], setIdentifier: 'secundaria', failover: 'SECONDARY' });
    }

    new CfnOutput(this, 'RepositorioImagenes', { value: this.repositorio.repositoryUri });
    new CfnOutput(this, 'RolDespliegueArn', { value: rolDespliegue.roleArn, description: 'Va en la variable AWS_ROL_DESPLIEGUE de GitHub' });
  }
}
