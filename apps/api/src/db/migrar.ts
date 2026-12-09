/** Aplica las migraciones pendientes. Uso: `pnpm db:migrate` (después de `pnpm build`). */
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

export async function migrar(url = process.env.DATABASE_URL): Promise<void> {
  if (!url) throw new Error('Falta DATABASE_URL');
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.join(__dirname, 'migraciones') });
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  migrar()
    .then(() => console.log('Migraciones aplicadas'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
