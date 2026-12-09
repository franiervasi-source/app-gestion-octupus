# 0004. Autenticación propia con 2FA obligatorio

Fecha: 2026-12-09 · Estado: aceptada

## Decisión
- Clave con argon2id (mínimo 12 caracteres). Bloqueo de 15 minutos tras 5 intentos fallidos.
- 2FA TOTP obligatorio para todos (Google o Microsoft Authenticator). El secreto se guarda cifrado con AES-256-GCM (`MFA_ENCRYPTION_KEY`).
- 10 códigos de recuperación de un solo uso, guardados como hash.
- Sesión en cookie httpOnly y SameSite=Lax. En la base queda solo el hash del token. Vence a los 30 minutos sin uso o a las 12 horas.
- Protección CSRF: toda escritura exige el encabezado `X-Octupus: 1`.
- Cada ingreso, fallo, bloqueo y cambio de 2FA queda en `eventos_seguridad`.

Se eligió sobre Cognito porque los usuarios y las sesiones se replican junto con la base y sobreviven al failover. Entrar con Microsoft se puede agregar después como otro método de primer factor, manteniendo el 2FA.
