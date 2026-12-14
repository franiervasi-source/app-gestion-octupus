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

## Actualización 14/12/2026: código por email
A pedido de Juan Ignacio, el segundo factor por defecto pasa a ser un **código de 6 números por email** en cada ingreso (Amazon SES, 0,10 USD cada 1.000 mails). Vence a los 10 minutos, se guarda solo su hash ligado a la sesión, admite 5 intentos, un reenvío por minuto y 5 por ingreso. Quien ya tenía la app autenticadora la conserva (`usuarios.segundo_factor = 'totp'`).

Es más débil que la app autenticadora: quien controle el correo de una persona y conozca su clave puede entrar. Se compensa con claves largas, bloqueo por intentos y aviso en el mail ("si no fuiste vos…"). Si hace falta volver a la app autenticadora para alguien: `update usuarios set segundo_factor = 'totp', mfa_activo = false where email = '...'` (en el próximo ingreso da de alta el QR).
