import { Controller, Get } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DbService } from './comun/db.service';
import { Publico } from './comun/decoradores';

/** Chequeo de salud para el balanceo y el failover de DNS: responde 200 solo si la base contesta. */
@Controller('salud')
export class SaludController {
  constructor(private readonly dbs: DbService) {}

  @Publico()
  @Get()
  async salud() {
    await this.dbs.db.execute(sql`select 1`);
    return { estado: 'ok', version: process.env.APP_VERSION ?? 'desarrollo', hora: new Date().toISOString() };
  }
}
