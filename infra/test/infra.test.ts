import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { RegionStack } from '../lib/region-stack';

const env = { account: '123456789012', region: 'us-east-1' };
const prod = Template.fromStack(new RegionStack(new App(), 'P', { env, entorno: 'produccion', modo: 'produccion', dominio: 'x.test', ecrUri: 'r/x', regionRespaldo: 'us-east-2' }));
const dev = Template.fromStack(new RegionStack(new App(), 'D', { env, entorno: 'desarrollo', modo: 'desarrollo', dominio: 'dev.x.test', ecrUri: 'r/x' }));
const rec = Template.fromStack(new RegionStack(new App(), 'R', { env: { ...env, region: 'us-east-2' }, entorno: 'produccion', modo: 'recuperacion', dominio: 'x.test', ecrUri: 'r/x', arnRespaldos: 'arn:respaldos', arnSecretoDb: 'arn:secreto' }));

describe('producción', () => {
  it('la base no es pública, está cifrada, protegida contra borrado y con 14 días de respaldo continuo', () => {
    prod.hasResourceProperties('AWS::RDS::DBInstance', { PubliclyAccessible: false, StorageEncrypted: true, DeletionProtection: true, BackupRetentionPeriod: 14, DBInstanceClass: 'db.t4g.micro' });
  });
  it('copia los respaldos de la base a la región de respaldo', () => {
    const cr = JSON.stringify(prod.findResources('Custom::AWS'));
    expect(cr).toContain('startDBInstanceAutomatedBackupsReplication');
    expect(cr).toContain('us-east-2');
  });
  it('no hay réplica corriendo todo el tiempo: una sola base', () => {
    prod.resourceCountIs('AWS::RDS::DBInstance', 1);
  });
  it('a la base solo se llega desde el servidor de la app', () => {
    prod.hasResourceProperties('AWS::EC2::SecurityGroupIngress', { FromPort: 5432, SourceSecurityGroupId: Match.anyValue() });
  });
  it('el bucket bloquea acceso público, versiona y copia a la otra región', () => {
    prod.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true },
      VersioningConfiguration: { Status: 'Enabled' },
      ReplicationConfiguration: Match.objectLike({ Rules: Match.anyValue() }),
    });
  });
  it('un servidor t4g.micro con IMDSv2, sin SSH y con una sola IP pública fija', () => {
    prod.hasResourceProperties('AWS::EC2::Instance', { InstanceType: 't4g.micro' });
    prod.hasResourceProperties('AWS::EC2::LaunchTemplate', { LaunchTemplateData: Match.objectLike({ MetadataOptions: { HttpTokens: 'required' } }) });
    prod.resourceCountIs('AWS::EC2::EIP', 1);
    expect(JSON.stringify(prod.findResources('AWS::EC2::SecurityGroup'))).not.toContain('"FromPort":22');
  });
  it('sin NAT gateway', () => {
    prod.resourceCountIs('AWS::EC2::NatGateway', 0);
  });
});

describe('desarrollo', () => {
  it('no tiene base administrada ni IP fija: PostgreSQL corre en el servidor', () => {
    dev.resourceCountIs('AWS::RDS::DBInstance', 0);
    dev.resourceCountIs('AWS::EC2::EIP', 0);
    dev.hasResourceProperties('AWS::EC2::Instance', { InstanceType: 't4g.nano' });
  });
  it('se apaga de noche y se prende los días hábiles', () => {
    dev.resourceCountIs('AWS::Scheduler::Schedule', 2);
    dev.hasResourceProperties('AWS::Scheduler::Schedule', { ScheduleExpressionTimezone: 'America/Argentina/Buenos_Aires', ScheduleExpression: 'cron(0 21 ? * * *)' });
  });
});

describe('recuperación', () => {
  it('restaura la base al último segundo desde los respaldos copiados', () => {
    rec.hasResourceProperties('AWS::RDS::DBInstance', { SourceDBInstanceAutomatedBackupsArn: 'arn:respaldos', UseLatestRestorableTime: true });
  });
});
