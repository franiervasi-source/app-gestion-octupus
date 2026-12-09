import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { codigosRecuperacion, sesiones, usuarios } from '../../../db/esquema';
import { cifrar, descifrar, sha256 } from '../../../comun/cifrado';
import { DbService } from '../../../comun/db.service';
import { SesionesService } from './sesiones.service';
import { randomBytes } from 'node:crypto';

export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 15;
export const LARGO_MINIMO_CLAVE = 12;
const EMISOR_2FA = 'Octupus Gestión';

authenticator.options = { window: 1 };

export const hashClave = (clave: string) => hash(clave, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

export function validarClaveNueva(clave: string, email: string): void {
  if (clave.length < LARGO_MINIMO_CLAVE) throw new BadRequestException(`La clave debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres`);
  if (clave.toLowerCase().includes(email.split('@')[0].toLowerCase())) throw new BadRequestException('La clave no puede contener tu usuario');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly dbs: DbService,
    private readonly sesiones: SesionesService,
  ) {}

  /** Primer paso: email y clave. Devuelve el token de una sesión parcial (falta el 2FA). */
  async ingresar(email: string, clave: string, ip: string, userAgent?: string) {
    const emailNorm = email.trim().toLowerCase();
    const [u] = await this.dbs.db.select().from(usuarios).where(eq(usuarios.email, emailNorm));
    const error = new UnauthorizedException('Email o clave incorrectos');
    if (!u || !u.activo) {
      await this.sesiones.evento('ingreso_fallido', { email: emailNorm, ip, detalle: u ? 'usuario inactivo' : 'usuario inexistente' });
      throw error;
    }
    if (u.bloqueadoHasta && u.bloqueadoHasta > new Date()) {
      await this.sesiones.evento('ingreso_bloqueado', { usuarioId: u.id, email: emailNorm, ip });
      throw new UnauthorizedException(`Usuario bloqueado por intentos fallidos. Probá de nuevo después de las ${u.bloqueadoHasta.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })}.`);
    }
    if (!(await verify(u.hashClave, clave))) {
      const intentos = u.intentosFallidos + 1;
      const bloquear = intentos >= MAX_INTENTOS;
      await this.dbs.db
        .update(usuarios)
        .set({ intentosFallidos: bloquear ? 0 : intentos, bloqueadoHasta: bloquear ? new Date(Date.now() + MINUTOS_BLOQUEO * 60_000) : null })
        .where(eq(usuarios.id, u.id));
      await this.sesiones.evento(bloquear ? 'usuario_bloqueado' : 'ingreso_fallido', { usuarioId: u.id, email: emailNorm, ip, detalle: `intento ${intentos}` });
      throw error;
    }
    await this.dbs.db.update(usuarios).set({ intentosFallidos: 0, bloqueadoHasta: null }).where(eq(usuarios.id, u.id));
    await this.sesiones.evento('clave_correcta', { usuarioId: u.id, email: emailNorm, ip });
    const token = await this.sesiones.crear(u.id, ip, userAgent);
    return { token, paso: u.mfaActivo ? 'verificar_2fa' : 'alta_2fa' };
  }

  /** Genera el secreto 2FA y el QR para la app autenticadora. Solo si el usuario todavía no tiene 2FA. */
  async iniciarAlta2fa(usuarioId: string, email: string, sesionId: string) {
    const [u] = await this.dbs.db.select({ mfaActivo: usuarios.mfaActivo }).from(usuarios).where(eq(usuarios.id, usuarioId));
    if (u?.mfaActivo) throw new BadRequestException('Ya tenés el segundo factor activado');
    const secreto = authenticator.generateSecret(20);
    await this.dbs.db.update(sesiones).set({ mfaSecretoAlta: cifrar(secreto) }).where(eq(sesiones.id, sesionId));
    const url = authenticator.keyuri(email, EMISOR_2FA, secreto);
    return { secreto, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) };
  }

  /** Confirma el alta con el primer código; activa el 2FA y devuelve los códigos de recuperación (se muestran una sola vez). */
  async confirmarAlta2fa(usuarioId: string, sesionId: string, codigo: string, ip: string) {
    const [s] = await this.dbs.db.select({ secreto: sesiones.mfaSecretoAlta }).from(sesiones).where(eq(sesiones.id, sesionId));
    if (!s?.secreto) throw new BadRequestException('Primero generá el código QR');
    const secreto = descifrar(s.secreto);
    if (!authenticator.check(codigo.replace(/\s/g, ''), secreto)) throw new BadRequestException('El código no es correcto. Revisá la hora del celular y probá de nuevo.');
    const codigos = Array.from({ length: 10 }, () => {
      const b = randomBytes(5).toString('hex').toUpperCase();
      return `${b.slice(0, 5)}-${b.slice(5)}`;
    });
    await this.dbs.transaccion({ usuarioId, ip }, async (tx) => {
      await tx.update(usuarios).set({ mfaActivo: true, mfaSecretoCifrado: cifrar(secreto) }).where(eq(usuarios.id, usuarioId));
      await tx.delete(codigosRecuperacion).where(eq(codigosRecuperacion.usuarioId, usuarioId));
      await tx.insert(codigosRecuperacion).values(codigos.map((c) => ({ usuarioId, hash: sha256(c) })));
    });
    await this.sesiones.marcarMfaVerificada(sesionId);
    await this.sesiones.evento('alta_2fa', { usuarioId, ip });
    return { codigosRecuperacion: codigos };
  }

  /** Verifica el código de la app autenticadora o un código de recuperación (que queda usado). */
  async verificar2fa(usuarioId: string, sesionId: string, codigo: string, ip: string) {
    const [u] = await this.dbs.db.select().from(usuarios).where(eq(usuarios.id, usuarioId));
    if (!u?.mfaActivo || !u.mfaSecretoCifrado) throw new BadRequestException('Tenés que dar de alta el segundo factor');
    const limpio = codigo.replace(/\s/g, '').toUpperCase();
    let ok = /^\d{6}$/.test(limpio) && authenticator.check(limpio, descifrar(u.mfaSecretoCifrado));
    let recuperacion = false;
    if (!ok && /^[0-9A-F]{5}-?[0-9A-F]{5}$/.test(limpio)) {
      const conGuion = limpio.includes('-') ? limpio : `${limpio.slice(0, 5)}-${limpio.slice(5)}`;
      const usado = await this.dbs.db
        .update(codigosRecuperacion)
        .set({ usadoEl: new Date() })
        .where(and(eq(codigosRecuperacion.usuarioId, usuarioId), eq(codigosRecuperacion.hash, sha256(conGuion)), isNull(codigosRecuperacion.usadoEl)))
        .returning({ id: codigosRecuperacion.id });
      ok = usado.length > 0;
      recuperacion = ok;
    }
    if (!ok) {
      await this.sesiones.evento('2fa_fallido', { usuarioId, ip });
      throw new UnauthorizedException('Código incorrecto');
    }
    await this.sesiones.marcarMfaVerificada(sesionId);
    await this.dbs.db.update(usuarios).set({ ultimoIngreso: new Date() }).where(eq(usuarios.id, usuarioId));
    await this.sesiones.evento(recuperacion ? 'ingreso_con_codigo_recuperacion' : 'ingreso_ok', { usuarioId, ip });
    return { ok: true };
  }

  async cambiarClave(usuarioId: string, sesionId: string, actual: string, nueva: string, ip: string) {
    const [u] = await this.dbs.db.select().from(usuarios).where(eq(usuarios.id, usuarioId));
    if (!u || !(await verify(u.hashClave, actual))) throw new BadRequestException('La clave actual no es correcta');
    validarClaveNueva(nueva, u.email);
    if (await verify(u.hashClave, nueva)) throw new BadRequestException('La clave nueva tiene que ser distinta de la actual');
    const nuevoHash = await hashClave(nueva);
    await this.dbs.transaccion({ usuarioId, ip }, (tx) => tx.update(usuarios).set({ hashClave: nuevoHash, debeCambiarClave: false }).where(eq(usuarios.id, usuarioId)));
    await this.sesiones.cerrarTodas(usuarioId, sesionId);
    await this.sesiones.evento('cambio_clave', { usuarioId, ip });
    return { ok: true };
  }
}
