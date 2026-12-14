import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import {
  codigosIngreso,
  codigosRecuperacion,
  sesiones,
  usuarios,
} from "../../../db/esquema";
import { cifrar, descifrar, sha256 } from "../../../comun/cifrado";
import { CorreoService } from "../../../comun/correo.service";
import { DbService } from "../../../comun/db.service";
import { SesionesService } from "./sesiones.service";
import { randomBytes, randomInt } from "node:crypto";

export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 15;
export const LARGO_MINIMO_CLAVE = 12;
const EMISOR_2FA = "Octupus Gestión";
export const MINUTOS_CODIGO_EMAIL = 10;
export const SEGUNDOS_ENTRE_ENVIOS = 60;
export const MAX_ENVIOS_POR_SESION = 5;
export const MAX_INTENTOS_CODIGO = 5;

/** Paso pendiente del ingreso para una sesión todavía sin segundo factor. */
export const pasoSegundoFactor = (u: {
  segundoFactor: string;
  mfaActivo: boolean;
}) =>
  u.segundoFactor === "email"
    ? "codigo_email"
    : u.mfaActivo
      ? "verificar_2fa"
      : "alta_2fa";

/** Muestra el email a medias: juanignacio@octupus.com → ju*******o@octupus.com */
export function emailOculto(email: string): string {
  const [n, d] = email.split("@");
  return `${n.slice(0, 2)}${"*".repeat(Math.max(1, n.length - 3))}${n.length > 2 ? n.slice(-1) : ""}@${d}`;
}

authenticator.options = { window: 1 };

export const hashClave = (clave: string) =>
  hash(clave, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

export function validarClaveNueva(clave: string, email: string): void {
  if (clave.length < LARGO_MINIMO_CLAVE)
    throw new BadRequestException(
      `La clave debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres`,
    );
  if (clave.toLowerCase().includes(email.split("@")[0].toLowerCase()))
    throw new BadRequestException("La clave no puede contener tu usuario");
}

@Injectable()
export class AuthService {
  constructor(
    private readonly dbs: DbService,
    private readonly sesiones: SesionesService,
    private readonly correo: CorreoService,
  ) {}

  /** Primer paso: email y clave. Devuelve el token de una sesión parcial (falta el 2FA). */
  async ingresar(email: string, clave: string, ip: string, userAgent?: string) {
    const emailNorm = email.trim().toLowerCase();
    const [u] = await this.dbs.db
      .select()
      .from(usuarios)
      .where(eq(usuarios.email, emailNorm));
    const error = new UnauthorizedException("Email o clave incorrectos");
    if (!u || !u.activo) {
      await this.sesiones.evento("ingreso_fallido", {
        email: emailNorm,
        ip,
        detalle: u ? "usuario inactivo" : "usuario inexistente",
      });
      throw error;
    }
    if (u.bloqueadoHasta && u.bloqueadoHasta > new Date()) {
      await this.sesiones.evento("ingreso_bloqueado", {
        usuarioId: u.id,
        email: emailNorm,
        ip,
      });
      throw new UnauthorizedException(
        `Usuario bloqueado por intentos fallidos. Probá de nuevo después de las ${u.bloqueadoHasta.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}.`,
      );
    }
    if (!(await verify(u.hashClave, clave))) {
      const intentos = u.intentosFallidos + 1;
      const bloquear = intentos >= MAX_INTENTOS;
      await this.dbs.db
        .update(usuarios)
        .set({
          intentosFallidos: bloquear ? 0 : intentos,
          bloqueadoHasta: bloquear
            ? new Date(Date.now() + MINUTOS_BLOQUEO * 60_000)
            : null,
        })
        .where(eq(usuarios.id, u.id));
      await this.sesiones.evento(
        bloquear ? "usuario_bloqueado" : "ingreso_fallido",
        {
          usuarioId: u.id,
          email: emailNorm,
          ip,
          detalle: `intento ${intentos}`,
        },
      );
      throw error;
    }
    await this.dbs.db
      .update(usuarios)
      .set({ intentosFallidos: 0, bloqueadoHasta: null })
      .where(eq(usuarios.id, u.id));
    await this.sesiones.evento("clave_correcta", {
      usuarioId: u.id,
      email: emailNorm,
      ip,
    });
    const token = await this.sesiones.crear(u.id, ip, userAgent);
    const paso = pasoSegundoFactor(u);
    if (paso === "codigo_email") {
      const [s] = await this.dbs.db
        .select({ id: sesiones.id })
        .from(sesiones)
        .where(eq(sesiones.tokenHash, sha256(token)));
      await this.enviarCodigoEmail(u.id, u.email, s.id, ip);
    }
    return {
      token,
      paso,
      ...(paso === "codigo_email" ? { email: emailOculto(u.email) } : {}),
    };
  }

  /** Manda un código de 6 números por email para esta sesión. Invalida los anteriores. */
  async enviarCodigoEmail(
    usuarioId: string,
    email: string,
    sesionId: string,
    ip: string,
  ) {
    const anteriores = await this.dbs.db
      .select({ creadoEl: codigosIngreso.creadoEl })
      .from(codigosIngreso)
      .where(eq(codigosIngreso.sesionId, sesionId))
      .orderBy(desc(codigosIngreso.creadoEl));
    if (anteriores.length >= MAX_ENVIOS_POR_SESION)
      throw new BadRequestException(
        "Ya te mandamos varios códigos. Volvé a ingresar con tu clave para pedir otro.",
      );
    const espera = anteriores[0]
      ? SEGUNDOS_ENTRE_ENVIOS -
        Math.floor((Date.now() - anteriores[0].creadoEl.getTime()) / 1000)
      : 0;
    if (espera > 0)
      throw new BadRequestException(
        `Esperá ${espera} segundos para pedir otro código`,
      );
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await this.dbs.db
      .update(codigosIngreso)
      .set({ usadoEl: new Date() })
      .where(
        and(
          eq(codigosIngreso.sesionId, sesionId),
          isNull(codigosIngreso.usadoEl),
        ),
      );
    await this.dbs.db
      .insert(codigosIngreso)
      .values({
        sesionId,
        usuarioId,
        hash: sha256(`${sesionId}:${codigo}`),
        expiraEl: new Date(Date.now() + MINUTOS_CODIGO_EMAIL * 60_000),
      });
    await this.correo
      .enviar({
        para: email,
        asunto: `${codigo} es tu código para ingresar a Octupus Gestión`,
        texto: `Tu código para ingresar a Octupus Gestión es ${codigo}.\n\nVence en ${MINUTOS_CODIGO_EMAIL} minutos y sirve una sola vez.\n\nSi no fuiste vos, alguien sabe tu clave: cambiala y avisale al administrador.`,
        html: `<p>Tu código para ingresar a <b>Octupus Gestión</b> es:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">${codigo}</p><p>Vence en ${MINUTOS_CODIGO_EMAIL} minutos y sirve una sola vez.</p><p style="color:#666">Si no fuiste vos, alguien sabe tu clave: cambiala y avisale al administrador.</p>`,
      })
      .catch(async (e: unknown) => {
        new Logger("Ingreso").error(
          `No se pudo mandar el código a ${email}: ${e instanceof Error ? e.message : e}`,
        );
        await this.sesiones.evento("codigo_email_fallido", {
          usuarioId,
          ip,
          detalle: e instanceof Error ? e.message.slice(0, 200) : "error",
        });
        throw new ServiceUnavailableException(
          "No pudimos mandarte el código por email. Probá de nuevo en unos minutos; si sigue igual, avisale al administrador.",
        );
      });
    await this.sesiones.evento("codigo_email_enviado", { usuarioId, ip });
    return { email: emailOculto(email) };
  }

  /** Verifica el código mandado por email: el último de la sesión, sin usar, vigente y con menos de 5 intentos. */
  private async verificarCodigoEmail(
    sesionId: string,
    codigo: string,
  ): Promise<boolean> {
    const [c] = await this.dbs.db
      .select()
      .from(codigosIngreso)
      .where(
        and(
          eq(codigosIngreso.sesionId, sesionId),
          isNull(codigosIngreso.usadoEl),
          gt(codigosIngreso.expiraEl, new Date()),
        ),
      )
      .orderBy(desc(codigosIngreso.creadoEl))
      .limit(1);
    if (!c)
      throw new UnauthorizedException("El código venció. Pedí uno nuevo.");
    if (c.hash !== sha256(`${sesionId}:${codigo}`)) {
      const intentos = c.intentos + 1;
      await this.dbs.db
        .update(codigosIngreso)
        .set({
          intentos,
          ...(intentos >= MAX_INTENTOS_CODIGO ? { usadoEl: new Date() } : {}),
        })
        .where(eq(codigosIngreso.id, c.id));
      if (intentos >= MAX_INTENTOS_CODIGO)
        throw new UnauthorizedException(
          "Demasiados intentos con este código. Pedí uno nuevo.",
        );
      return false;
    }
    await this.dbs.db
      .update(codigosIngreso)
      .set({ usadoEl: new Date() })
      .where(eq(codigosIngreso.id, c.id));
    return true;
  }

  /** Genera el secreto 2FA y el QR para la app autenticadora. Solo si el usuario todavía no tiene 2FA. */
  async iniciarAlta2fa(usuarioId: string, email: string, sesionId: string) {
    const [u] = await this.dbs.db
      .select({
        mfaActivo: usuarios.mfaActivo,
        segundoFactor: usuarios.segundoFactor,
      })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId));
    if (u?.mfaActivo)
      throw new BadRequestException("Ya tenés el segundo factor activado");
    if (u?.segundoFactor === "email")
      throw new BadRequestException("Tu segundo factor es el código por email");
    const secreto = authenticator.generateSecret(20);
    await this.dbs.db
      .update(sesiones)
      .set({ mfaSecretoAlta: cifrar(secreto) })
      .where(eq(sesiones.id, sesionId));
    const url = authenticator.keyuri(email, EMISOR_2FA, secreto);
    return {
      secreto,
      url,
      qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }),
    };
  }

  /** Confirma el alta con el primer código; activa el 2FA y devuelve los códigos de recuperación (se muestran una sola vez). */
  async confirmarAlta2fa(
    usuarioId: string,
    sesionId: string,
    codigo: string,
    ip: string,
  ) {
    const [s] = await this.dbs.db
      .select({ secreto: sesiones.mfaSecretoAlta })
      .from(sesiones)
      .where(eq(sesiones.id, sesionId));
    if (!s?.secreto)
      throw new BadRequestException("Primero generá el código QR");
    const secreto = descifrar(s.secreto);
    if (!authenticator.check(codigo.replace(/\s/g, ""), secreto))
      throw new BadRequestException(
        "El código no es correcto. Revisá la hora del celular y probá de nuevo.",
      );
    const codigos = Array.from({ length: 10 }, () => {
      const b = randomBytes(5).toString("hex").toUpperCase();
      return `${b.slice(0, 5)}-${b.slice(5)}`;
    });
    await this.dbs.transaccion({ usuarioId, ip }, async (tx) => {
      await tx
        .update(usuarios)
        .set({ mfaActivo: true, mfaSecretoCifrado: cifrar(secreto) })
        .where(eq(usuarios.id, usuarioId));
      await tx
        .delete(codigosRecuperacion)
        .where(eq(codigosRecuperacion.usuarioId, usuarioId));
      await tx
        .insert(codigosRecuperacion)
        .values(codigos.map((c) => ({ usuarioId, hash: sha256(c) })));
    });
    await this.sesiones.marcarMfaVerificada(sesionId);
    await this.sesiones.evento("alta_2fa", { usuarioId, ip });
    return { codigosRecuperacion: codigos };
  }

  /** Verifica el código de la app autenticadora o un código de recuperación (que queda usado). */
  async verificar2fa(
    usuarioId: string,
    sesionId: string,
    codigo: string,
    ip: string,
  ) {
    const [u] = await this.dbs.db
      .select()
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId));
    const porEmail = u?.segundoFactor === "email";
    if (!porEmail && (!u?.mfaActivo || !u.mfaSecretoCifrado))
      throw new BadRequestException("Tenés que dar de alta el segundo factor");
    const limpio = codigo.replace(/\s/g, "").toUpperCase();
    let ok =
      /^\d{6}$/.test(limpio) &&
      (porEmail
        ? await this.verificarCodigoEmail(sesionId, limpio)
        : authenticator.check(limpio, descifrar(u!.mfaSecretoCifrado!)));
    let recuperacion = false;
    if (!ok && !porEmail && /^[0-9A-F]{5}-?[0-9A-F]{5}$/.test(limpio)) {
      const conGuion = limpio.includes("-")
        ? limpio
        : `${limpio.slice(0, 5)}-${limpio.slice(5)}`;
      const usado = await this.dbs.db
        .update(codigosRecuperacion)
        .set({ usadoEl: new Date() })
        .where(
          and(
            eq(codigosRecuperacion.usuarioId, usuarioId),
            eq(codigosRecuperacion.hash, sha256(conGuion)),
            isNull(codigosRecuperacion.usadoEl),
          ),
        )
        .returning({ id: codigosRecuperacion.id });
      ok = usado.length > 0;
      recuperacion = ok;
    }
    if (!ok) {
      await this.sesiones.evento("2fa_fallido", { usuarioId, ip });
      throw new UnauthorizedException(
        porEmail
          ? "Código incorrecto. Revisá el último mail que te mandamos."
          : "Código incorrecto",
      );
    }
    await this.sesiones.marcarMfaVerificada(sesionId);
    await this.dbs.db
      .update(usuarios)
      .set({ ultimoIngreso: new Date() })
      .where(eq(usuarios.id, usuarioId));
    await this.sesiones.evento(
      recuperacion ? "ingreso_con_codigo_recuperacion" : "ingreso_ok",
      { usuarioId, ip },
    );
    return { ok: true };
  }

  async cambiarClave(
    usuarioId: string,
    sesionId: string,
    actual: string,
    nueva: string,
    ip: string,
  ) {
    const [u] = await this.dbs.db
      .select()
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId));
    if (!u || !(await verify(u.hashClave, actual)))
      throw new BadRequestException("La clave actual no es correcta");
    validarClaveNueva(nueva, u.email);
    if (await verify(u.hashClave, nueva))
      throw new BadRequestException(
        "La clave nueva tiene que ser distinta de la actual",
      );
    const nuevoHash = await hashClave(nueva);
    await this.dbs.transaccion({ usuarioId, ip }, (tx) =>
      tx
        .update(usuarios)
        .set({ hashClave: nuevoHash, debeCambiarClave: false })
        .where(eq(usuarios.id, usuarioId)),
    );
    await this.sesiones.cerrarTodas(usuarioId, sesionId);
    await this.sesiones.evento("cambio_clave", { usuarioId, ip });
    return { ok: true };
  }
}
