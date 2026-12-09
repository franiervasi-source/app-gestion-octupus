import { RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

/** En la región de respaldo vive solo el bucket que recibe la copia de los archivos (centavos por mes). */
export class RespaldoStack extends Stack {
  constructor(scope: Construct, id: string, p: StackProps & { entorno: string }) {
    super(scope, id, p);
    new s3.Bucket(this, 'RespaldoArchivos', {
      bucketName: `octupus-${p.entorno}-respaldo-archivos-${this.account}-${this.region}`,
      versioned: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
  }
}
