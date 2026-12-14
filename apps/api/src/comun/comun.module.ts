import { Global, Module } from '@nestjs/common';
import { CorreoService } from './correo.service';
import { DbService } from './db.service';

@Global()
@Module({ providers: [DbService, CorreoService], exports: [DbService, CorreoService] })
export class ComunModule {}
