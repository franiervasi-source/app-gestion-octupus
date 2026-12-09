# Despliegue en AWS

Una sola cuenta de AWS (la de info@octupuscloud.com), sin AWS Organizations: unir la cuenta a una organización hace perder los créditos gratuitos. Región principal N. Virginia (us-east-1) y de respaldo Ohio (us-east-2). Costos en `costos.md`.

## Una sola vez

1. **Usuario para desplegar.** Con el usuario raíz solo se activa el MFA y se crea un usuario administrador en IAM Identity Center (o un usuario IAM con MFA). Después no se usa más la cuenta raíz.
2. **Preparar CDK y lo global** (desde una terminal con AWS CLI y ese usuario):
   ```bash
   cd infra && pnpm install
   npx cdk bootstrap aws://CUENTA/us-east-1 aws://CUENTA/us-east-2
   npx cdk deploy Octupus-Global Octupus-Respaldo
   ```
   Anotar los outputs `RolDespliegueArn` y `RepositorioImagenes`.
3. **Secretos de la app** en Parameter Store (SecureString). Para producción, crearlos también en us-east-2 **con los mismos valores**: si `MFA_ENCRYPTION_KEY` difiere, nadie puede entrar después de una recuperación.
   ```bash
   for E in desarrollo produccion; do
     aws ssm put-parameter --type SecureString --name /octupus/$E/SESSION_SECRET --value "$(openssl rand -hex 32)"
     aws ssm put-parameter --type SecureString --name /octupus/$E/MFA_ENCRYPTION_KEY --value "$(openssl rand -base64 32)"
     aws ssm put-parameter --type String --name /octupus/$E/MAIL_FROM --value "gestion@octupuscloud.com"
     aws ssm put-parameter --type String --name /octupus/$E/version --value "inicial"
   done
   aws ssm put-parameter --type String --name /octupus/desarrollo/ZONA_DNS --value <id de la zona octupuscloud.com en Route 53>
   ```
4. **Variables en GitHub** (Settings → Environments): crear `desarrollo` y `produccion` (este con revisores obligatorios). En cada uno: `AWS_ROL_DESPLIEGUE`, `AWS_REGION=us-east-1`, `ECR_REPOSITORIO` y `ENTORNO` (`desarrollo` o `produccion`).
5. **Primera imagen**: mergear a `main` (o correr el flujo "Desplegar" a mano) para que haya una imagen en ECR.
6. **Entornos**:
   ```bash
   npx cdk deploy Octupus-Desarrollo
   npx cdk deploy Octupus-Produccion
   npx cdk deploy Octupus-Global -c ipProduccion=<output IpServidor> -c emailAlertas=<email>
   ```
   El último paso crea el registro DNS de `gestion.octupuscloud.com`, el chequeo de salud y el aviso por email si la app deja de responder.
7. **Primer administrador** (Session Manager al servidor de producción):
   ```bash
   cd /opt/octupus && docker compose exec -e SEED_ADMIN_EMAIL=persona@octupuscloud.com app node api/dist/db/semilla.js
   ```

## Cada versión

- Merge a `main` → se despliega solo en desarrollo (si el servidor de desarrollo está prendido).
- Tag `vAAAA.MM.N` (por ejemplo `v2027.01.1`) → espera aprobación en GitHub y despliega producción.
- Las migraciones de la base se aplican solas al arrancar la app.

## Volver a una versión anterior

```bash
aws ssm put-parameter --name /octupus/produccion/version --type String --overwrite --value <tag anterior>
aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:App,Values=octupus-produccion --parameters commands="/opt/octupus/actualizar.sh"
```
Si la versión nueva traía una migración, revisar antes que la anterior sea compatible con el esquema nuevo.
