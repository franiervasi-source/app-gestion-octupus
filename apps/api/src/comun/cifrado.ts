import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from './config';

/** Cifra con AES-256-GCM. Se usa para los secretos de 2FA guardados en la base. */
export function cifrar(texto: string): string {
  const clave = Buffer.from(config().MFA_ENCRYPTION_KEY, 'base64');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave, iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), datos].map((b) => b.toString('base64')).join('.');
}

export function descifrar(cifrado: string): string {
  const clave = Buffer.from(config().MFA_ENCRYPTION_KEY, 'base64');
  const [iv, tag, datos] = cifrado.split('.').map((p) => Buffer.from(p, 'base64'));
  const d = createDecipheriv('aes-256-gcm', clave, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString('utf8');
}

export const sha256 = (texto: string): string => createHash('sha256').update(texto).digest('hex');
export const tokenAleatorio = (bytes = 32): string => randomBytes(bytes).toString('base64url');

/** Clave temporal legible: 4 grupos de 4 caracteres sin letras ambiguas. */
export function claveTemporal(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const b = randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += alfabeto[b[i] % alfabeto.length] + (i % 4 === 3 && i < 15 ? '-' : '');
  return s;
}
