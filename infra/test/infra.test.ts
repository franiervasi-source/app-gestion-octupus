import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { RegionStack } from '../lib/region-stack';

const env = { account: '123456789012', region: 'us-east-1' };
const prod = Template.fromStack(new RegionStack(new App(), 'P', { env, entorno: 'produccion', rol: 'primaria', dominio: 'x.test', ecrUri: 'r/x', bucketReplica: 'destino' }));

describe('infraestructura de producción', () => {
  it('la base no es pública, está cifrada, protegida contra borrado y con 14 días de respaldo continuo', () => {
    prod.hasResourceProperties('AWS::RDS::DBInstance', { PubliclyAccessible: false, StorageEncrypted: true, DeletionProtection: true, BackupRetentionPeriod: 14 });
  });
  it('a la base solo se llega desde el servidor de la app', () => {
    prod.hasResourceProperties('AWS::EC2::SecurityGroupIngress', { FromPort: 5432, SourceSecurityGroupId: Match.anyValue() });
  });
  it('el bucket bloquea acceso público, versiona y replica a la otra región', () => {
    prod.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true },
      VersioningConfiguration: { Status: 'Enabled' },
      ReplicationConfiguration: Match.objectLike({ Rules: Match.anyValue() }),
    });
  });
  it('el servidor exige IMDSv2 y no abre SSH', () => {
    prod.hasResourceProperties('AWS::EC2::LaunchTemplate', { LaunchTemplateData: Match.objectLike({ MetadataOptions: { HttpTokens: 'required' } }) });
    const ingresos = JSON.stringify(prod.findResources('AWS::EC2::SecurityGroup'));
    expect(ingresos).not.toContain('"FromPort":22');
  });
});
