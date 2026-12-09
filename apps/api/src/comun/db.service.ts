import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as esquema from '../db/esquema';
import { config } from './config';

export type Db = NodePgDatabase<typeof esquema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Quién hace el cambio: lo usan los triggers de auditoría. */
export interface ContextoCambio {
  usuarioId: string | null;
  ip?: string | null;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool: Pool;
  readonly db: Db;

  constructor() {
    this.pool = new Pool({ connectionString: config().DATABASE_URL, max: 10 });
    this.db = drizzle(this.pool, { schema: esquema });
  }

  /**
   * Toda escritura de negocio pasa por acá: abre una transacción y le dice a
   * PostgreSQL quién es el usuario, para que la auditoría lo registre.
   */
  async transaccion<T>(ctx: ContextoCambio, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.usuario_id', ${ctx.usuarioId ?? ''}, true), set_config('app.ip', ${ctx.ip ?? ''}, true)`);
      return fn(tx);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
