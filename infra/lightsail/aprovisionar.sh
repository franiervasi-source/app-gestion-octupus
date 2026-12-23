#!/bin/bash
# Crea (o completa, si ya existe algo) la infraestructura de ~10 USD/mes en Amazon Lightsail.
# Lo corre el flujo "Infraestructura" de GitHub con el rol octupus-github-despliegue, o una persona en CloudShell.
#   - octupus-principal (us-east-1, 5 USD): app de producción + PostgreSQL principal
#   - octupus-respaldo  (us-east-2, 5 USD): réplica en vivo, archivo de cambios, copia diaria, desarrollo y vigía
# Respeta el tope de CLAUDE.md: no crea nada que no esté en la estimación de docs/runbooks/costos.md.
set -euo pipefail
R1=us-east-1; R2=us-east-2
EMAIL_AVISOS=${EMAIL_AVISOS:-juanignacio@octupus.com}
CUENTA=$(aws sts get-caller-identity --query Account --output text)
ps() { aws ssm get-parameter --region $R1 --name "/octupus/$1" --query Parameter.Value --output text 2>/dev/null || true; }
put() { aws ssm put-parameter --region $R1 --name "/octupus/$1" --type "${3:-String}" --value "$2" --overwrite >/dev/null; }
secreto() { [ -n "$(ps "$1")" ] || put "$1" "$2" SecureString; }
log() { echo "== $*"; }

log "Secretos (Parameter Store estándar: sin costo)"
for E in produccion desarrollo; do
  secreto $E/SESSION_SECRET "$(openssl rand -hex 32)"
  secreto $E/MFA_ENCRYPTION_KEY "$(openssl rand -base64 32)"
  secreto $E/DB_CLAVE "$(openssl rand -hex 24)"
  [ -n "$(ps $E/version)" ] || put $E/version inicial
done
secreto produccion/REPLICADOR_CLAVE "$(openssl rand -hex 24)"

log "Repositorio de imágenes (ECR, conserva 5 versiones)"
aws ecr describe-repositories --region $R1 --repository-names octupus-app >/dev/null 2>&1 || \
  aws ecr create-repository --region $R1 --repository-name octupus-app --image-scanning-configuration scanOnPush=true >/dev/null
aws ecr put-lifecycle-policy --region $R1 --repository-name octupus-app --lifecycle-policy-text \
  '{"rules":[{"rulePriority":1,"description":"Conserva 5","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":5},"action":{"type":"expire"}}]}' >/dev/null
put ecr "$CUENTA.dkr.ecr.$R1.amazonaws.com/octupus-app"

log "Avisos por email (SNS: los primeros 1.000 emails por mes son gratis)"
SNS=$(aws sns create-topic --region $R1 --name octupus-avisos --query TopicArn --output text)
aws sns list-subscriptions-by-topic --region $R1 --topic-arn "$SNS" --query 'Subscriptions[].Endpoint' --output text | grep -q "$EMAIL_AVISOS" || \
  aws sns subscribe --region $R1 --topic-arn "$SNS" --protocol email --notification-endpoint "$EMAIL_AVISOS" >/dev/null
put avisos-sns "$SNS"

log "Correo para los códigos de ingreso (SES: 0,10 USD cada 1.000 mails)"
DOMINIO_CORREO=${DOMINIO_CORREO:-octupus.com}
# El dominio se verifica con 3 registros DKIM en su DNS; mientras tanto sirve la dirección de avisos (se verifica con un clic)
aws sesv2 get-email-identity --region $R1 --email-identity "$DOMINIO_CORREO" >/dev/null 2>&1 || aws sesv2 create-email-identity --region $R1 --email-identity "$DOMINIO_CORREO" >/dev/null
aws sesv2 get-email-identity --region $R1 --email-identity "$EMAIL_AVISOS" >/dev/null 2>&1 || aws sesv2 create-email-identity --region $R1 --email-identity "$EMAIL_AVISOS" >/dev/null
echo "Registros DKIM para el DNS de $DOMINIO_CORREO (tipo CNAME):"
for t in $(aws sesv2 get-email-identity --region $R1 --email-identity "$DOMINIO_CORREO" --query 'DkimAttributes.Tokens' --output text); do echo "  $t._domainkey.$DOMINIO_CORREO -> $t.dkim.amazonses.com"; done
echo "Estado: dominio $(aws sesv2 get-email-identity --region $R1 --email-identity "$DOMINIO_CORREO" --query VerificationStatus --output text), $EMAIL_AVISOS $(aws sesv2 get-email-identity --region $R1 --email-identity "$EMAIL_AVISOS" --query VerificationStatus --output text)"
for E in produccion desarrollo; do [ -n "$(ps $E/MAIL_FROM)" ] || put $E/MAIL_FROM "Octupus Gestion <$EMAIL_AVISOS>"; done

log "Rol de los servidores (sin claves: se registran en Systems Manager)"
aws iam get-role --role-name octupus-servidores >/dev/null 2>&1 || aws iam create-role --role-name octupus-servidores \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ssm.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
aws iam attach-role-policy --role-name octupus-servidores --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam put-role-policy --role-name octupus-servidores --policy-name octupus-servidores --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[
 {\"Effect\":\"Allow\",\"Action\":[\"ssm:GetParameter\"],\"Resource\":\"arn:aws:ssm:$R1:$CUENTA:parameter/octupus/*\"},
 {\"Effect\":\"Allow\",\"Action\":[\"ecr:GetAuthorizationToken\",\"ecr:BatchGetImage\",\"ecr:GetDownloadUrlForLayer\"],\"Resource\":\"*\"},
 {\"Effect\":\"Allow\",\"Action\":[\"sns:Publish\"],\"Resource\":\"$SNS\"},
 {\"Effect\":\"Allow\",\"Action\":[\"ses:SendEmail\"],\"Resource\":\"arn:aws:ses:$R1:$CUENTA:identity/*\"},
 {\"Effect\":\"Allow\",\"Action\":[\"lightsail:GetDomain\",\"lightsail:UpdateDomainEntry\"],\"Resource\":\"*\"}]}"

log "IPs fijas (sin costo mientras estén asignadas)"
ip_fija() { aws lightsail get-static-ip --region "$1" --static-ip-name "$2" >/dev/null 2>&1 || aws lightsail allocate-static-ip --region "$1" --static-ip-name "$2" >/dev/null
  aws lightsail get-static-ip --region "$1" --static-ip-name "$2" --query staticIp.ipAddress --output text; }
IP1=$(ip_fija $R1 octupus-principal-ip); IP2=$(ip_fija $R2 octupus-respaldo-ip)
put ip-principal "$IP1"; put ip-respaldo "$IP2"
# Dirección provisoria hasta activar el dominio propio con el flujo "Dominio propio" (ver docs/runbooks/despliegue.md)
[ -n "$(ps produccion/dominio)" ] || put produccion/dominio "${IP1//./-}.sslip.io"
[ -n "$(ps desarrollo/dominio)" ] || put desarrollo/dominio "${IP2//./-}.sslip.io"
[ -n "$(ps zona-dns)" ] || put zona-dns ninguna

log "Plan de 5 USD (Linux, 512 MB, IPv4)"
plan() { aws lightsail get-bundles --region "$1" --query "bundles[?price==\`5.0\` && isActive && contains(supportedPlatforms, 'LINUX_UNIX') && !contains(bundleId, 'ipv6')].bundleId | [0]" --output text; }

servidor() { # region nombre rol zona
  local region=$1 nombre=$2 rol=$3 zona=$4
  if aws lightsail get-instance --region "$region" --instance-name "$nombre" >/dev/null 2>&1; then echo "$nombre ya existe"; return; fi
  local act; act=$(aws ssm create-activation --region $R1 --iam-role octupus-servidores --registration-limit 1 \
    --default-instance-name "$nombre" --tags Key=App,Value=octupus Key=Rol,Value="$rol" --expiration-date "$(date -u -d '+1 day' +%FT%TZ)" --output json)
  local datos
  # Lightsail antepone su propio script y ejecuta todo con sh (no bash): el arranque se escribe a un archivo
  # y se corre con bash, porque usa opciones que sh no tiene (set -o pipefail).
  datos="#!/bin/sh
cat > /root/arranque.sh <<'OCTUPUS_FIN'
export ROL=$rol ACTIVACION_ID=$(echo "$act" | jq -r .ActivationId) ACTIVACION_CODIGO=$(echo "$act" | jq -r .ActivationCode) REGION_SSM=$R1
$(cat "$(dirname "$0")/servidor/arranque.sh")
OCTUPUS_FIN
chmod 700 /root/arranque.sh
bash /root/arranque.sh"
  aws lightsail create-instances --region "$region" --instance-names "$nombre" --availability-zone "$zona" \
    --blueprint-id ubuntu_24_04 --bundle-id "$(plan "$region")" --user-data "$datos" --tags key=App,value=octupus >/dev/null
  aws lightsail wait instance-running --region "$region" --instance-name "$nombre" 2>/dev/null || sleep 60
  echo "$nombre creado"
}
servidor $R1 octupus-principal principal ${R1}a
servidor $R2 octupus-respaldo respaldo ${R2}a
sleep 20
aws lightsail attach-static-ip --region $R1 --static-ip-name octupus-principal-ip --instance-name octupus-principal >/dev/null 2>&1 || true
aws lightsail attach-static-ip --region $R2 --static-ip-name octupus-respaldo-ip --instance-name octupus-respaldo >/dev/null 2>&1 || true

log "Firewall: solo HTTP/HTTPS al público; sin SSH; la base del principal solo para el respaldo"
aws lightsail put-instance-public-ports --region $R1 --instance-name octupus-principal --port-infos \
  "fromPort=80,toPort=80,protocol=TCP" "fromPort=443,toPort=443,protocol=TCP" "fromPort=5432,toPort=5432,protocol=TCP,cidrs=$IP2/32" >/dev/null
aws lightsail put-instance-public-ports --region $R2 --instance-name octupus-respaldo --port-infos \
  "fromPort=80,toPort=80,protocol=TCP" "fromPort=443,toPort=443,protocol=TCP" >/dev/null

echo
echo "LISTO. Principal $IP1 (https://$(ps produccion/dominio)) · Respaldo $IP2 (https://$(ps desarrollo/dominio))"
echo "Costo fijo: 2 × 5 USD = 10 USD/mes. Confirmá el email de SNS que llega a $EMAIL_AVISOS."
