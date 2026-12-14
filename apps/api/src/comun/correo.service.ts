import { Injectable, Logger } from '@nestjs/common';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { fromIni } from '@aws-sdk/credential-providers';
import { config } from './config';

export interface Correo {
  para: string;
  asunto: string;
  texto: string;
  html?: string;
}

/** Correos "enviados" cuando no hay SES configurado (desarrollo y pruebas). */
export const buzonLocal: Correo[] = [];

/**
 * Envío de correos con Amazon SES (0,10 USD cada 1.000 mails). Sin SES_REGION y MAIL_FROM
 * (desarrollo y pruebas) no sale nada: el correo queda en `buzonLocal` y en el log, sin su contenido.
 */
@Injectable()
export class CorreoService {
  private readonly log = new Logger('Correo');
  configurado(): boolean {
    const c = config();
    return Boolean(c.SES_REGION && c.MAIL_FROM);
  }

  async enviar(correo: Correo): Promise<void> {
    const c = config();
    if (!this.configurado()) {
      if (c.NODE_ENV === 'production') throw new Error('Falta configurar el envío de correos (SES_REGION y MAIL_FROM)');
      buzonLocal.push(correo);
      this.log.log(`Correo de prueba para ${correo.para}: ${correo.asunto}`);
      return;
    }
    // Cliente nuevo en cada envío y sin la memoria del SDK: el servidor renueva sus credenciales
    // temporales en el archivo y hay que leerlas de nuevo cada vez
    const credenciales = process.env.AWS_SHARED_CREDENTIALS_FILE ? fromIni({ ignoreCache: true }) : undefined;
    await new SESv2Client({ region: c.SES_REGION, credentials: credenciales }).send(
      new SendEmailCommand({
        FromEmailAddress: c.MAIL_FROM,
        Destination: { ToAddresses: [correo.para] },
        Content: {
          Simple: {
            Subject: { Data: correo.asunto, Charset: 'UTF-8' },
            Body: { Text: { Data: correo.texto, Charset: 'UTF-8' }, ...(correo.html ? { Html: { Data: correo.html, Charset: 'UTF-8' } } : {}) },
          },
        },
      }),
    );
  }
}
