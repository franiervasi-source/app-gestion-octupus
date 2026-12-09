import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps, Tags } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as cr from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';
import { scriptArranque } from './servidor';

export interface RegionProps extends StackProps {
  entorno: 'desarrollo' | 'produccion';
  /**
   * produccion: servidor + PostgreSQL administrado (RDS) con respaldo continuo copiado a otra región.
   * desarrollo: un servidor chico con PostgreSQL en Docker, que se apaga de noche y los fines de semana.
   * recuperacion: solo se despliega si cae la región principal; restaura la base desde los respaldos copiados.
   */
  modo: 'produccion' | 'desarrollo' | 'recuperacion';
  dominio: string;
  ecrUri: string;
  /** produccion: región a la que se copian los respaldos y los archivos. */
  regionRespaldo?: string;
  /** recuperacion: ARN de los respaldos copiados (output ArnRespaldosCopiados) y del secreto replicado. */
  arnRespaldos?: string;
  arnSecretoDb?: string;
}

/**
 * Lo que vive en una región: red, servidor de la app, PostgreSQL y bucket de archivos.
 * Diseño de bajo costo (ver docs/runbooks/costos.md): un solo servidor activo y la región de
 * respaldo en frío, con los respaldos de la base y los archivos copiados allá.
 */
export class RegionStack extends Stack {
  /** Zonas fijas: así el synth no necesita consultar la cuenta de AWS. */
  override get availabilityZones(): string[] {
    return [`${this.region}a`, `${this.region}b`];
  }

  constructor(scope: Construct, id: string, p: RegionProps) {
    super(scope, id, p);
    const prod = p.modo !== 'desarrollo';
    const nombre = `octupus-${p.entorno}`;
    Tags.of(this).add('App', nombre);
    Tags.of(this).add('Entorno', p.entorno);

    // Red: subredes públicas para el servidor y aisladas para la base. Sin NAT (ahorra ~32 USD/mes).
    const vpc = new ec2.Vpc(this, 'Red', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: 'publica', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        ...(prod ? [{ name: 'datos', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 }] : []),
      ],
    });
    const sgApp = new ec2.SecurityGroup(this, 'SgApp', { vpc, description: 'Servidor de la app: solo HTTP y HTTPS' });
    sgApp.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS');
    sgApp.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP (redirige a HTTPS y valida el certificado)');
    const clave = new kms.Key(this, 'ClaveDatos', { enableKeyRotation: true, description: `Cifrado de la base y archivos de ${nombre}`, removalPolicy: prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY });

    // ── Base de datos ──
    let hostDb: string | undefined;
    let arnSecreto: string | undefined;
    if (prod) {
      const sgDb = new ec2.SecurityGroup(this, 'SgDb', { vpc, description: 'PostgreSQL: solo desde el servidor de la app', allowAllOutbound: false });
      sgDb.addIngressRule(sgApp, ec2.Port.tcp(5432), 'PostgreSQL desde la app');
      const subredesDb = new rds.SubnetGroup(this, 'SubredesDb', { vpc, description: 'Subredes aisladas de la base', vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED } });

      if (p.modo === 'produccion') {
        const db = new rds.DatabaseInstance(this, 'Base', {
          instanceIdentifier: nombre,
          engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_16 }),
          instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
          vpc,
          subnetGroup: subredesDb,
          securityGroups: [sgDb],
          databaseName: 'octupus',
          credentials: rds.Credentials.fromGeneratedSecret('octupus', { replicaRegions: p.regionRespaldo ? [{ region: p.regionRespaldo }] : [] }),
          allocatedStorage: 20,
          maxAllocatedStorage: 100,
          storageType: rds.StorageType.GP3,
          storageEncrypted: true,
          storageEncryptionKey: clave,
          // Respaldo continuo: RDS sube el registro de transacciones cada 5 minutos y permite restaurar a cualquier segundo.
          backupRetention: Duration.days(14),
          copyTagsToSnapshot: true,
          deletionProtection: true,
          removalPolicy: RemovalPolicy.SNAPSHOT,
          publiclyAccessible: false,
          autoMinorVersionUpgrade: true,
          enablePerformanceInsights: false,
        });
        hostDb = db.instanceEndpoint.hostname;
        arnSecreto = db.secret!.secretArn;

        // Copia continua de los respaldos a la otra región (con restauración al segundo allá también).
        // Reemplaza a la réplica que corría todo el tiempo: mismo margen de 5 minutos de datos, ~13 USD/mes menos.
        if (p.regionRespaldo) {
          const copia = new cr.AwsCustomResource(this, 'CopiaRespaldos', {
            onCreate: {
              service: 'RDS',
              action: 'startDBInstanceAutomatedBackupsReplication',
              region: p.regionRespaldo,
              parameters: { SourceDBInstanceArn: db.instanceArn, BackupRetentionPeriod: 7, KmsKeyId: `arn:aws:kms:${p.regionRespaldo}:${this.account}:alias/aws/rds` },
              physicalResourceId: cr.PhysicalResourceId.fromResponse('DBInstanceAutomatedBackup.DBInstanceAutomatedBackupsArn'),
            },
            onDelete: { service: 'RDS', action: 'stopDBInstanceAutomatedBackupsReplication', region: p.regionRespaldo, parameters: { SourceDBInstanceArn: db.instanceArn } },
            policy: cr.AwsCustomResourcePolicy.fromStatements([
              new iam.PolicyStatement({ actions: ['rds:StartDBInstanceAutomatedBackupsReplication', 'rds:StopDBInstanceAutomatedBackupsReplication'], resources: ['*'] }),
              new iam.PolicyStatement({ actions: ['kms:DescribeKey', 'kms:CreateGrant'], resources: ['*'] }),
            ]),
            installLatestAwsSdk: false,
          });
          clave.grant(new iam.ServicePrincipal('rds.amazonaws.com'), 'kms:Decrypt', 'kms:DescribeKey', 'kms:CreateGrant');
          new CfnOutput(this, 'ArnRespaldosCopiados', { value: copia.getResponseField('DBInstanceAutomatedBackup.DBInstanceAutomatedBackupsArn'), description: 'Se usa para recuperar en la otra región' });
        }
        new CfnOutput(this, 'ArnSecretoBase', { value: arnSecreto });
      } else {
        // Recuperación: base nueva restaurada al último segundo disponible desde los respaldos copiados.
        const restaurada = new rds.CfnDBInstance(this, 'BaseRestaurada', {
          dbInstanceIdentifier: `${nombre}-recuperada`,
          sourceDbInstanceAutomatedBackupsArn: p.arnRespaldos!,
          useLatestRestorableTime: true,
          dbInstanceClass: 'db.t4g.micro',
          engine: 'postgres',
          dbSubnetGroupName: subredesDb.subnetGroupName,
          vpcSecurityGroups: [sgDb.securityGroupId],
          publiclyAccessible: false,
          deletionProtection: true,
          backupRetentionPeriod: 14,
        });
        hostDb = restaurada.attrEndpointAddress;
        arnSecreto = p.arnSecretoDb!;
      }
    }

    // ── Archivos (PDF de facturas, recibos, extractos) ──
    const archivos = new s3.Bucket(this, 'Archivos', {
      bucketName: `${nombre}-archivos-${this.account}-${this.region}`,
      versioned: true,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: clave,
      bucketKeyEnabled: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      autoDeleteObjects: !prod,
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(365) }],
    });
    if (p.modo === 'produccion' && p.regionRespaldo) {
      // Copia de los archivos en la región de respaldo, en clase de almacenamiento barata.
      const destino = `${nombre}-respaldo-archivos-${this.account}-${p.regionRespaldo}`;
      const rolReplica = new iam.Role(this, 'RolReplicaArchivos', { assumedBy: new iam.ServicePrincipal('s3.amazonaws.com') });
      archivos.grantRead(rolReplica);
      clave.grantDecrypt(rolReplica);
      rolReplica.addToPolicy(new iam.PolicyStatement({ actions: ['s3:ReplicateObject', 's3:ReplicateDelete', 's3:ReplicateTags'], resources: [`arn:aws:s3:::${destino}/*`] }));
      (archivos.node.defaultChild as s3.CfnBucket).replicationConfiguration = {
        role: rolReplica.roleArn,
        rules: [{ status: 'Enabled', destination: { bucket: `arn:aws:s3:::${destino}`, storageClass: 'STANDARD_IA' }, sourceSelectionCriteria: { sseKmsEncryptedObjects: { status: 'Enabled' } } }],
      };
      new CfnOutput(this, 'BucketRespaldoArchivos', { value: destino, description: 'Crear en la región de respaldo antes de desplegar (docs/runbooks/despliegue.md)' });
    }

    // ── Servidor de la app ── Docker con la imagen de ECR detrás de Caddy. Administración por Session Manager (sin SSH).
    const rol = new iam.Role(this, 'RolServidor', { assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'), managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')] });
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/octupus/${p.entorno}/*`] }));
    if (arnSecreto) rol.addToPolicy(new iam.PolicyStatement({ actions: ['secretsmanager:GetSecretValue'], resources: [arnSecreto] }));
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken', 'ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer'], resources: ['*'] }));
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ses:SendEmail', 'ses:SendRawEmail', 'bedrock:InvokeModel'], resources: ['*'] }));
    if (!prod) rol.addToPolicy(new iam.PolicyStatement({ actions: ['route53:ChangeResourceRecordSets'], resources: ['arn:aws:route53:::hostedzone/*'] }));
    archivos.grantReadWrite(rol);
    clave.grantEncryptDecrypt(rol);

    const servidor = new ec2.Instance(this, 'Servidor', {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: sgApp,
      role: rol,
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, prod ? ec2.InstanceSize.MICRO : ec2.InstanceSize.NANO),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({ cpuType: ec2.AmazonLinuxCpuType.ARM_64 }),
      blockDevices: [{ deviceName: '/dev/xvda', volume: ec2.BlockDeviceVolume.ebs(prod ? 20 : 12, { encrypted: true, volumeType: ec2.EbsDeviceVolumeType.GP3 }) }],
      requireImdsv2: true,
      associatePublicIpAddress: true,
      userData: ec2.UserData.custom(scriptArranque({ entorno: p.entorno, region: this.region, ecrUri: p.ecrUri, dominio: p.dominio, secretoDbArn: arnSecreto, hostDb })),
      userDataCausesReplacement: false,
    });

    if (prod) {
      // IP fija para el DNS (cada IPv4 pública cuesta ~3,6 USD/mes en AWS: hay una sola).
      const ip = new ec2.CfnEIP(this, 'IpFija', { instanceId: servidor.instanceId });
      new CfnOutput(this, 'IpServidor', { value: ip.ref, description: 'IP fija del servidor: va en el DNS' });
    } else {
      // Desarrollo: se apaga a las 21 y se prende a las 8, de lunes a viernes (hora de Buenos Aires).
      const rolHorario = new iam.Role(this, 'RolHorario', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com') });
      rolHorario.addToPolicy(new iam.PolicyStatement({ actions: ['ec2:StartInstances', 'ec2:StopInstances'], resources: [`arn:aws:ec2:${this.region}:${this.account}:instance/${servidor.instanceId}`] }));
      const horario = (idH: string, accion: 'startInstances' | 'stopInstances', cron: string) =>
        new scheduler.CfnSchedule(this, idH, {
          scheduleExpression: `cron(${cron})`,
          scheduleExpressionTimezone: 'America/Argentina/Buenos_Aires',
          flexibleTimeWindow: { mode: 'OFF' },
          target: { arn: `arn:aws:scheduler:::aws-sdk:ec2:${accion}`, roleArn: rolHorario.roleArn, input: JSON.stringify({ InstanceIds: [servidor.instanceId] }) },
        });
      horario('Prender', 'startInstances', '0 8 ? * MON-FRI *');
      horario('Apagar', 'stopInstances', '0 21 ? * * *');
      new CfnOutput(this, 'IdServidor', { value: servidor.instanceId, description: 'La IP cambia al prenderse: ver docs/runbooks/despliegue.md' });
    }
    new CfnOutput(this, 'BucketArchivos', { value: archivos.bucketName });
  }
}
