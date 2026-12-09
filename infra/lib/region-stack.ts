import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps, Tags } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { scriptArranque } from './servidor';

export interface RegionProps extends StackProps {
  entorno: 'desarrollo' | 'produccion';
  rol: 'primaria' | 'secundaria';
  dominio: string;
  ecrUri: string;
  /** Solo en la secundaria: ARN de la base primaria para crear la réplica. */
  arnDbPrimaria?: string;
  /** Solo en la secundaria: ARN del secreto de la base primaria (replicado a esta región). */
  arnSecretoDb?: string;
  /** Solo en la primaria de producción: bucket de destino de la replicación de archivos. */
  bucketReplica?: string;
}

/**
 * Lo que vive en una región: red, servidor de la app, PostgreSQL y bucket de archivos.
 * Primaria: base principal con respaldo continuo (PITR, registro de transacciones cada 5 minutos).
 * Secundaria: réplica asincrónica de la base y servidor en espera.
 */
export class RegionStack extends Stack {
  /** Zonas fijas: así el synth no necesita consultar la cuenta de AWS. */
  override get availabilityZones(): string[] {
    return [`${this.region}a`, `${this.region}b`];
  }

  constructor(scope: Construct, id: string, p: RegionProps) {
    super(scope, id, p);
    const prod = p.entorno === 'produccion';
    const nombre = `octupus-${p.entorno}`;
    Tags.of(this).add('App', nombre);
    Tags.of(this).add('Entorno', p.entorno);

    // Red: subredes públicas para el servidor y aisladas para la base. Sin NAT (ahorra ~32 USD/mes).
    const vpc = new ec2.Vpc(this, 'Red', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: 'publica', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        { name: 'datos', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });
    const sgApp = new ec2.SecurityGroup(this, 'SgApp', { vpc, description: 'Servidor de la app: solo HTTP y HTTPS' });
    sgApp.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS');
    sgApp.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP (redirige a HTTPS y valida el certificado)');
    const sgDb = new ec2.SecurityGroup(this, 'SgDb', { vpc, description: 'PostgreSQL: solo desde el servidor de la app', allowAllOutbound: false });
    sgDb.addIngressRule(sgApp, ec2.Port.tcp(5432), 'PostgreSQL desde la app');

    const subredesDb = new rds.SubnetGroup(this, 'SubredesDb', { vpc, description: 'Subredes aisladas de la base', vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED } });
    const clave = new kms.Key(this, 'ClaveDatos', { enableKeyRotation: true, description: `Cifrado de la base y archivos de ${nombre}`, removalPolicy: RemovalPolicy.RETAIN });

    let hostDb: string;
    let arnSecreto: string;
    if (p.rol === 'primaria') {
      const db = new rds.DatabaseInstance(this, 'Base', {
        instanceIdentifier: nombre,
        engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_16 }),
        instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
        vpc,
        subnetGroup: subredesDb,
        securityGroups: [sgDb],
        databaseName: 'octupus',
        credentials: rds.Credentials.fromGeneratedSecret('octupus', { replicaRegions: prod ? [{ region: 'us-east-2' }] : [] }),
        allocatedStorage: 20,
        maxAllocatedStorage: 100,
        storageEncrypted: true,
        storageEncryptionKey: clave,
        // Respaldo continuo: RDS sube el registro de transacciones cada 5 minutos y permite restaurar a cualquier segundo.
        backupRetention: Duration.days(prod ? 14 : 3),
        copyTagsToSnapshot: true,
        deletionProtection: prod,
        removalPolicy: prod ? RemovalPolicy.SNAPSHOT : RemovalPolicy.DESTROY,
        publiclyAccessible: false,
        autoMinorVersionUpgrade: true,
        enablePerformanceInsights: false,
        cloudwatchLogsExports: ['postgresql'],
      });
      hostDb = db.instanceEndpoint.hostname;
      arnSecreto = db.secret!.secretArn;
      new CfnOutput(this, 'ArnBase', { value: db.instanceArn });
      new CfnOutput(this, 'ArnSecretoBase', { value: arnSecreto });
    } else {
      // Réplica en otra región: se promueve a principal en el failover.
      const replica = new rds.CfnDBInstance(this, 'Replica', {
        dbInstanceIdentifier: `${nombre}-replica`,
        sourceDbInstanceIdentifier: p.arnDbPrimaria!,
        sourceRegion: 'us-east-1',
        dbInstanceClass: 'db.t4g.micro',
        dbSubnetGroupName: subredesDb.subnetGroupName,
        vpcSecurityGroups: [sgDb.securityGroupId],
        kmsKeyId: clave.keyArn,
        storageEncrypted: true,
        publiclyAccessible: false,
        deletionProtection: true,
      });
      hostDb = replica.attrEndpointAddress;
      arnSecreto = p.arnSecretoDb!;
    }

    // Archivos (PDF de facturas, recibos, extractos) con versionado.
    const archivos = new s3.Bucket(this, 'Archivos', {
      bucketName: `${nombre}-archivos-${this.account}-${this.region}`,
      versioned: true,
      encryption: s3.BucketEncryption.KMS,
      encryptionKey: clave,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: prod ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      autoDeleteObjects: !prod,
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(365) }],
    });
    if (p.bucketReplica) {
      const rolReplica = new iam.Role(this, 'RolReplicaArchivos', { assumedBy: new iam.ServicePrincipal('s3.amazonaws.com') });
      archivos.grantRead(rolReplica);
      rolReplica.addToPolicy(new iam.PolicyStatement({ actions: ['s3:ReplicateObject', 's3:ReplicateDelete', 's3:ReplicateTags'], resources: [`arn:aws:s3:::${p.bucketReplica}/*`] }));
      rolReplica.addToPolicy(new iam.PolicyStatement({ actions: ['kms:Encrypt', 'kms:GenerateDataKey'], resources: ['*'] }));
      (archivos.node.defaultChild as s3.CfnBucket).replicationConfiguration = {
        role: rolReplica.roleArn,
        rules: [{ status: 'Enabled', destination: { bucket: `arn:aws:s3:::${p.bucketReplica}` }, sourceSelectionCriteria: { sseKmsEncryptedObjects: { status: 'Enabled' } } }],
      };
    }

    // Servidor de la app: Docker con la imagen de ECR detrás de Caddy. Acceso de administración por Session Manager (sin SSH).
    const rol = new iam.Role(this, 'RolServidor', { assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'), managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')] });
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ssm:GetParameter'], resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/octupus/${p.entorno}/*`] }));
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['secretsmanager:GetSecretValue'], resources: [arnSecreto] }));
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken', 'ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer'], resources: ['*'] }));
    rol.addToPolicy(new iam.PolicyStatement({ actions: ['ses:SendEmail', 'ses:SendRawEmail', 'bedrock:InvokeModel'], resources: ['*'] }));
    archivos.grantReadWrite(rol);
    clave.grantEncryptDecrypt(rol);

    const servidor = new ec2.Instance(this, 'Servidor', {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: sgApp,
      role: rol,
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, p.rol === 'primaria' ? ec2.InstanceSize.SMALL : ec2.InstanceSize.MICRO),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({ cpuType: ec2.AmazonLinuxCpuType.ARM_64 }),
      blockDevices: [{ deviceName: '/dev/xvda', volume: ec2.BlockDeviceVolume.ebs(20, { encrypted: true }) }],
      requireImdsv2: true,
      userData: ec2.UserData.custom(scriptArranque({ entorno: p.entorno, region: this.region, ecrUri: p.ecrUri, dominio: p.dominio, secretoDbArn: arnSecreto, hostDb, iniciarApp: p.rol === 'primaria' })),
      userDataCausesReplacement: false,
    });
    const ip = new ec2.CfnEIP(this, 'IpFija', { instanceId: servidor.instanceId });

    new CfnOutput(this, 'IpServidor', { value: ip.ref, description: 'IP fija del servidor: va en el DNS' });
    new CfnOutput(this, 'BucketArchivos', { value: archivos.bucketName });
  }
}
