# Despliegue en AWS

Cuenta: la de info@octupuscloud.com. Regiones: N. Virginia (us-east-1, primaria) y Ohio (us-east-2, secundaria).

## Una sola vez

1. **Acceso para desplegar.** Con un usuario administrador de la cuenta (no root), en una terminal con AWS CLI:
   ```bash
   cd infra && pnpm install
   npx cdk bootstrap aws://CUENTA/us-east-1 aws://CUENTA/us-east-2
   npx cdk deploy Octupus-Global
   ```
   Anotar los outputs `RolDespliegueArn` y `RepositorioImagenes`.

2. **Variables en GitHub** (Settings → Environments): crear `desarrollo` y `produccion` (este con revisores obligatorios). En cada uno: `AWS_ROL_DESPLIEGUE`, `AWS_REGION=us-east-1`, `ECR_REPOSITORIO` y `ENTORNO` (`desarrollo` o `produccion`).

3. **Secretos de la app** en Parameter Store (SecureString), por entorno y región:
   ```bash
   for E in desarrollo produccion; do
     aws ssm put-parameter --type SecureString --name /octupus/$E/SESSION_SECRET --value "$(openssl rand -hex 32)"
     aws ssm put-parameter --type SecureString --name /octupus/$E/MFA_ENCRYPTION_KEY --value "$(openssl rand -base64 32)"
     aws ssm put-parameter --type String --name /octupus/$E/MAIL_FROM --value "gestion@octupuscloud.com"
     aws ssm put-parameter --type String --name /octupus/$E/version --value "inicial"
   done
   ```
   Para producción, crearlos también en us-east-2 **con los mismos valores** (si `MFA_ENCRYPTION_KEY` difiere, nadie puede entrar después de un failover).

4. **Primera imagen**: mergear a `main` (o correr el flujo "Desplegar" a mano) para que quede una imagen en ECR.

5. **Entornos**:
   ```bash
   npx cdk deploy Octupus-Desarrollo
   npx cdk deploy Octupus-Produccion-Primaria
   npx cdk deploy Octupus-Produccion-Secundaria -c arnSecretoDb=<output ArnSecretoBase>
   npx cdk deploy Octupus-Global -c ipPrimaria=<IP primaria> -c ipSecundaria=<IP secundaria>
   ```
   El último paso crea el chequeo de salud y el DNS con failover para `gestion.octupuscloud.com`. El dominio `dev.gestion.octupuscloud.com` apunta a la IP de desarrollo (registro A manual o en la zona).

6. **Primer administrador** (desde el servidor, por Session Manager):
   ```bash
   docker compose -f /opt/octupus/compose.yml exec -e SEED_ADMIN_EMAIL=persona@octupuscloud.com app node api/dist/db/semilla.js
   ```

## Cada versión

- Merge a `main` → se despliega solo en desarrollo.
- Tag `vAAAA.MM.N` (por ejemplo `v2027.01.1`) → espera aprobación en GitHub y despliega producción.
- Las migraciones se aplican solas al arrancar el contenedor.

## Volver a una versión anterior

```bash
aws ssm put-parameter --name /octupus/produccion/version --type String --overwrite --value <tag anterior>
aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:App,Values=octupus-produccion --parameters commands="/opt/octupus/actualizar.sh"
```
Si la versión nueva tenía una migración, revisar antes si la anterior es compatible con el esquema nuevo.
