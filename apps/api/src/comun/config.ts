import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres'),
  MFA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'MFA_ENCRYPTION_KEY debe ser 32 bytes en base64'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  PORT: z.coerce.number().default(3000),
  SES_REGION: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  // Duraciones de sesión (minutos)
  SESION_INACTIVIDAD_MIN: z.coerce.number().default(30),
  SESION_MAXIMA_MIN: z.coerce.number().default(12 * 60),
});

export type Config = z.infer<typeof esquema>;

let cache: Config | undefined;
export function config(): Config {
  if (!cache) {
    const r = esquema.safeParse(process.env);
    if (!r.success) {
      throw new Error('Configuración inválida: ' + r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    cache = r.data;
  }
  return cache;
}

/** Solo para tests: vuelve a leer las variables de entorno. */
export function reiniciarConfig(): void {
  cache = undefined;
}
