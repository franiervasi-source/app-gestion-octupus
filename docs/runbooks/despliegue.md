# Despliegue en AWS (Lightsail)

Cuenta 831738147571 (info@octupuscloud.com), plan Paid. Tope de 10 USD por mes (ver `costos.md`).

## Ya hecho (09/12/2026)
- `infra/scripts/configurar-cuenta.sh` en CloudShell: presupuesto, avisos, freno y rol `octupus-github-despliegue` para GitHub (OIDC, sin claves).

## Una sola vez
1. **Rama `main`** en GitHub, creada desde `feat/base-plataforma`, como rama por defecto y protegida.
2. **Entornos en GitHub** (Settings → Environments): `desarrollo` y `produccion` (este con revisores obligatorios). En la configuración del repo, variable `AWS_ROL_DESPLIEGUE` = `arn:aws:iam::831738147571:role/octupus-github-despliegue`.
3. **Servidores**: correr el flujo **Infraestructura** (Actions → Infraestructura → Run workflow) y aprobarlo. Crea los dos servidores, sus IPs fijas, el firewall, los secretos, el repositorio de imágenes y los avisos. Al terminar muestra las dos direcciones provisorias.
4. **Confirmar el email de SNS** que llega a juanignacio@octupus.com (avisos de caída).
5. **Primera publicación**: Actions → Desplegar → Run workflow → entorno `produccion` (o crear un tag `vAAAA.MM.N` sobre `main`). Producción va al principal; desarrollo, al respaldo.
6. **Primer administrador** (Systems Manager → Fleet Manager → octupus-principal → Run command, o desde CloudShell):
   ```bash
   aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:Rol,Values=principal \
     --parameters commands='["cd /opt/octupus && docker compose exec -T -e SEED_ADMIN_EMAIL=persona@octupus.com app node api/dist/db/semilla.js"]'
   ```
   La clave temporal aparece en la salida del comando.

## Dominio propio
Mientras no se delegue el dominio, la app responde en direcciones provisorias del tipo `3-4-5-6.sslip.io` (con HTTPS). Para usar `gestion.octupuscloud.com`:
1. Crear la zona en Lightsail: `aws lightsail create-domain --region us-east-1 --domain-name gestion.octupuscloud.com`.
2. En el proveedor del dominio octupuscloud.com, agregar registros **NS** para `gestion` apuntando a los 4 servidores de nombres que muestra Lightsail.
3. Crear los registros A de `gestion.octupuscloud.com` (IP del principal) y `dev.gestion.octupuscloud.com` (IP del respaldo).
4. Actualizar los parámetros `/octupus/produccion/dominio`, `/octupus/desarrollo/dominio` y `/octupus/zona-dns` (= `gestion.octupuscloud.com`) y volver a publicar. Desde ahí el vigía cambia el DNS solo si cae el principal.

## Cada versión
- Merge a `main` → desarrollo (servidor de respaldo).
- Tag `vAAAA.MM.N` → espera aprobación y publica producción (servidor principal).
- Las migraciones de la base se aplican solas al arrancar la app.

## Correo de los códigos de ingreso (SES)
- El flujo **Infraestructura** crea en SES el dominio `octupus.com` y la dirección de avisos, y muestra en su registro los 3 registros **CNAME de DKIM** para el DNS de octupus.com.
- Mientras el dominio no esté verificado, los mails salen desde la dirección de avisos (`/octupus/<entorno>/MAIL_FROM`), que se verifica con el link que manda AWS. SES arranca en modo prueba: solo manda a direcciones o dominios verificados. Para mandar a correos de otros dominios (por ejemplo, el estudio contable) hay que pedir la salida del modo prueba en la consola de SES.
- La app usa las credenciales temporales del servidor (`/root/.aws/credentials`, renovadas por Systems Manager), copiadas cada 10 minutos a `/opt/octupus/aws/credentials` para el usuario de la app.
- Si el envío falla, nadie con código por email puede ingresar. Para destrabar a un administrador: Systems Manager → Run command en el principal → `docker compose exec -T db psql -U octupus -c "update usuarios set segundo_factor='totp', mfa_activo=false where email='...'"`; en el próximo ingreso da de alta la app autenticadora.

## Copia de 2026 desde APPLYSYS (hasta el pase)
1. Traer el libro diario de APPLYSYS a Datos del ERP (Excel o, para pocos días, leído de Impuestos y Contabilidad → Contabilidad General → Libro Diario). La importación reemplaza el rango de fechas.
2. Leer en APPLYSYS → Compras → Proveedor → Comprobante a Pagar lo que se debe hoy a cada proveedor.
3. `POST /api/contabilidad/copiar-applysys` (permiso contabilidad:aprobar, sociedad Pizquiz) con `plan` (Plan de Cuentas de APPLYSYS), `saldosIniciales.clientes` (Saldo Anterior al 01/01/2026 de cada cliente) y `aPagarHoy`.
4. Verificar: sumas y saldos contra el diario de APPLYSYS, saldo de cada cliente contra su Resumen de Cuenta y de cada proveedor contra Comprobantes a Pagar.
