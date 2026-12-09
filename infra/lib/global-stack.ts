import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

export interface GlobalProps extends StackProps {
  repoGithub: string;
  zonaHospedada: string;
  dominio: string;
  regionRespaldo: string;
  /** IP fija del servidor de producción (output IpServidor), después del primer despliegue. */
  ipProduccion?: string;
  /** A quién avisar si la app deja de responder. */
  emailAlertas?: string;
}

/** Lo que es único para la cuenta: imágenes Docker, acceso de GitHub, DNS y aviso de caída. */
export class GlobalStack extends Stack {
  constructor(scope: Construct, id: string, p: GlobalProps) {
    super(scope, id, p);

    const repositorio = new ecr.Repository(this, 'Imagenes', {
      repositoryName: 'octupus-app',
      imageScanOnPush: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [{ maxImageCount: 15, description: 'Conserva las últimas 15 versiones' }],
    });
    // Copia de las imágenes en la región de respaldo, para poder recuperar aunque caiga la principal.
    new ecr.CfnReplicationConfiguration(this, 'ReplicaImagenes', {
      replicationConfiguration: { rules: [{ destinations: [{ region: p.regionRespaldo, registryId: this.account }] }] },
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
    repositorio.grantPullPush(rolDespliegue);
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:PutParameter'], resources: [`arn:aws:ssm:*:${this.account}:parameter/octupus/*/version`] }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:SendCommand'], resources: ['*'], conditions: { StringLike: { 'ssm:resourceTag/App': 'octupus-*' } } }));
    rolDespliegue.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:SendCommand'], resources: ['arn:aws:ssm:*::document/AWS-RunShellScript'] }));

    // DNS de producción y aviso por email si la app deja de responder.
    if (p.ipProduccion) {
      const zona = route53.HostedZone.fromLookup(this, 'Zona', { domainName: p.zonaHospedada });
      new route53.ARecord(this, 'DnsProduccion', { zone: zona, recordName: p.dominio, target: route53.RecordTarget.fromIpAddresses(p.ipProduccion), ttl: Duration.minutes(1) });
      const chequeo = new route53.CfnHealthCheck(this, 'ChequeoSalud', {
        healthCheckConfig: { type: 'HTTPS', fullyQualifiedDomainName: p.dominio, resourcePath: '/api/salud', port: 443, requestInterval: 30, failureThreshold: 3 },
      });
      const aviso = new sns.Topic(this, 'AvisoCaida', { displayName: 'Octupus: la app no responde' });
      if (p.emailAlertas) aviso.addSubscription(new subs.EmailSubscription(p.emailAlertas));
      new cloudwatch.Alarm(this, 'AlarmaCaida', {
        alarmDescription: 'La app no responde /api/salud. Ver docs/runbooks/recuperacion.md',
        metric: new cloudwatch.Metric({ namespace: 'AWS/Route53', metricName: 'HealthCheckStatus', dimensionsMap: { HealthCheckId: chequeo.attrHealthCheckId }, statistic: 'Minimum', period: Duration.minutes(1) }),
        threshold: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
        evaluationPeriods: 3,
      }).addAlarmAction(new actions.SnsAction(aviso));
    }

    new CfnOutput(this, 'RepositorioImagenes', { value: repositorio.repositoryUri });
    new CfnOutput(this, 'RolDespliegueArn', { value: rolDespliegue.roleArn, description: 'Va en la variable AWS_ROL_DESPLIEGUE de GitHub' });
  }
}
