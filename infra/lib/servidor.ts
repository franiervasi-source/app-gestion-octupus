/**
 * Script de arranque del servidor de la app (Amazon Linux 2023, ARM).
 * Instala Docker, deja /opt/octupus/actualizar.sh y levanta la app detrás de Caddy (HTTPS automático).
 * Los secretos se leen en el momento de Parameter Store y Secrets Manager: nunca quedan en la imagen ni en el repo.
 * Sin base administrada (desarrollo), PostgreSQL corre en un contenedor del mismo servidor.
 */
export function scriptArranque(o: { entorno: string; region: string; ecrUri: string; dominio: string; secretoDbArn?: string; hostDb?: string }): string {
  const baseLocal = !o.hostDb;
  const urlDb = baseLocal
    ? 'DATABASE_URL=postgresql://octupus:$(cat /opt/octupus/db.clave)@db:5432/octupus'
    : `DB=$(aws secretsmanager get-secret-value --secret-id ${o.secretoDbArn} --query SecretString --output text)
USR=$(echo "$DB" | jq -r .username); CLAVE_DB=$(echo "$DB" | jq -r .password | jq -sRr @uri)
DATABASE_URL="postgresql://$USR:$CLAVE_DB@${o.hostDb}:5432/octupus?sslmode=no-verify"`;
  return `#!/bin/bash
set -euo pipefail
dnf install -y docker jq
systemctl enable --now docker
mkdir -p /usr/local/lib/docker/cli-plugins
curl -sSL https://github.com/docker/compose/releases/download/v2.30.3/docker-compose-linux-aarch64 -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
mkdir -p /opt/octupus
${baseLocal ? '[ -f /opt/octupus/db.clave ] || (openssl rand -hex 24 > /opt/octupus/db.clave && chmod 600 /opt/octupus/db.clave)' : ''}
cat > /opt/octupus/Caddyfile <<'CADDY'
${o.dominio} {
  encode gzip
  reverse_proxy app:3000
}
CADDY
cat > /opt/octupus/actualizar.sh <<'SCRIPT'
#!/bin/bash
# Baja la versión publicada en /octupus/${o.entorno}/version y reinicia la app.
set -euo pipefail
export AWS_REGION=${o.region}
p() { aws ssm get-parameter --with-decryption --name "/octupus/${o.entorno}/$1" --query Parameter.Value --output text; }
VERSION=$(p version)
${urlDb}
cat > /opt/octupus/.env <<ENV
DATABASE_URL=$DATABASE_URL
SESSION_SECRET=$(p SESSION_SECRET)
MFA_ENCRYPTION_KEY=$(p MFA_ENCRYPTION_KEY)
WEB_ORIGIN=https://${o.dominio}
APP_VERSION=$VERSION
SES_REGION=${o.region}
MAIL_FROM=$(p MAIL_FROM)
ENV
chmod 600 /opt/octupus/.env
cat > /opt/octupus/compose.yml <<COMPOSE
services:
  app:
    image: ${o.ecrUri}:$VERSION
    env_file: .env
    restart: always${baseLocal ? '\n    depends_on: [db]' : ''}
  caddy:
    image: caddy:2
    ports: ["80:80", "443:443"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile", "caddy:/data"]
    restart: always${baseLocal ? `
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: octupus
      POSTGRES_DB: octupus
      POSTGRES_PASSWORD_FILE: /run/secrets/clave
    volumes: ["pg:/var/lib/postgresql/data", "/opt/octupus/db.clave:/run/secrets/clave:ro"]
    restart: always` : ''}
volumes:
  caddy:${baseLocal ? '\n  pg:' : ''}
COMPOSE
aws ecr get-login-password | docker login --username AWS --password-stdin ${o.ecrUri.split('/')[0]}
cd /opt/octupus && docker compose pull && docker compose up -d
SCRIPT
chmod +x /opt/octupus/actualizar.sh
${baseLocal ? `# Desarrollo: la IP cambia cada vez que se prende; al arrancar se actualiza el DNS de ${o.dominio}.
cat > /var/lib/cloud/scripts/per-boot/dns.sh <<'DNS'
#!/bin/bash
export AWS_REGION=${o.region}
ZONA=$(aws ssm get-parameter --name /octupus/${o.entorno}/ZONA_DNS --query Parameter.Value --output text) || exit 0
T=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
IP=$(curl -s -H "X-aws-ec2-metadata-token: $T" http://169.254.169.254/latest/meta-data/public-ipv4)
aws route53 change-resource-record-sets --hosted-zone-id "$ZONA" --change-batch "{\\"Changes\\":[{\\"Action\\":\\"UPSERT\\",\\"ResourceRecordSet\\":{\\"Name\\":\\"${o.dominio}\\",\\"Type\\":\\"A\\",\\"TTL\\":60,\\"ResourceRecords\\":[{\\"Value\\":\\"$IP\\"}]}}]}"
DNS
chmod +x /var/lib/cloud/scripts/per-boot/dns.sh
/var/lib/cloud/scripts/per-boot/dns.sh || true` : ''}
/opt/octupus/actualizar.sh
`;
}
