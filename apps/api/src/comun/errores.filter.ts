import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

/** Traduce errores a respuestas JSON en castellano. Los errores de base conocidos se explican; el resto no filtra detalles. */
@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly log = new Logger('Errores');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      const cuerpo = error.getResponse();
      res.status(error.getStatus()).json(typeof cuerpo === 'string' ? { mensaje: cuerpo } : normalizar(cuerpo as Record<string, unknown>));
      return;
    }
    const pg = buscarErrorPg(error);
    if (pg) {
      const mapa: Record<string, [number, string]> = {
        '23505': [HttpStatus.CONFLICT, 'Ya existe un registro con esos datos'],
        '23503': [HttpStatus.CONFLICT, 'El registro está relacionado con otros datos'],
        '22P02': [HttpStatus.BAD_REQUEST, 'Formato de dato inválido'],
        P0002: [HttpStatus.NOT_FOUND, pg.message],
        OC001: [HttpStatus.BAD_REQUEST, pg.message],
        OC002: [HttpStatus.CONFLICT, pg.message],
      };
      const m = mapa[pg.code];
      if (m) {
        res.status(m[0]).json({ mensaje: m[1] });
        return;
      }
    }
    this.log.error(error instanceof Error ? error.stack : String(error));
    res.status(500).json({ mensaje: 'Error interno. Ya quedó registrado.' });
  }
}

function normalizar(c: Record<string, unknown>): Record<string, unknown> {
  if ('mensaje' in c) return c;
  const m = c.message;
  return { mensaje: Array.isArray(m) ? m.join('; ') : (m ?? 'Error') };
}

function buscarErrorPg(e: unknown): { code: string; message: string } | undefined {
  let actual: unknown = e;
  for (let i = 0; i < 4 && actual; i++) {
    const x = actual as { code?: unknown; message?: string; cause?: unknown };
    if (typeof x.code === 'string' && /^[0-9A-Z]{5}$/.test(x.code)) return { code: x.code, message: x.message ?? '' };
    actual = x.cause;
  }
  return undefined;
}
