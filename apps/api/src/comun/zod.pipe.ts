import { BadRequestException, PipeTransform } from '@nestjs/common';
import { ZodSchema } from 'zod';

/** Valida el cuerpo o la query con un esquema zod y devuelve los datos tipados. */
export class ValidarZod<T> implements PipeTransform<unknown, T> {
  constructor(private readonly esquema: ZodSchema<T>) {}
  transform(valor: unknown): T {
    const r = this.esquema.safeParse(valor);
    if (!r.success) {
      throw new BadRequestException({ mensaje: 'Datos inválidos', errores: r.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })) });
    }
    return r.data;
  }
}
