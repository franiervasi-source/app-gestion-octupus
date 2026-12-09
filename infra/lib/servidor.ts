/**
 * Script de arranque del servidor de la app (Amazon Linux 2023, ARM).
 * Instala Docker, deja /opt/octupus/actualizar.sh y levanta la app detrás de Caddy (HTTPS automático).
 * Los secretos se leen en el momento de Parameter Store y Secrets Manager: nunca quedan en la imagen ni en el repo.
 */
export function scriptArranque(o: { entorno: string; region: string; ecrUri: string; dominio: string; secretoDbArn: string; hostDb: string; iniciarApp: boolean }): string {
  return `#!/bin/bash
set -euo pipefail
dnf install -y docker jq
systemctl enable --now docker
mkdir -p /usr/local/lib/docker/cli-plugins
curl -sSL https://github.com/docker/compose/releases/download/v2.30.3/docker-compose-linux-aarch64 -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
mkdir -p /opt/octupus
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
DB=$(aws secretsmanager get-secret-value --secret-id ${o.secretoDbArn} --query SecretString --output text)
USR=$(echo "$DB" | jq -r .username); PWD_DB=$(echo "$DB" | jq -r .password | jq -sRr @uri)
cat > /opt/octupus/.env <<ENV
DATABASE_URL=postgresql://$USR:$PWD_DB@${o.hostDb}:5432/octupus?sslmode=no-verify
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
    restart: always
  caddy:
    image: caddy:2
    ports: ["80:80", "443:443"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile", "caddy:/data"]
    restart: always
volumes:
  caddy:
COMPOSE
aws ecr get-login-password | docker login --username AWS --password-stdin ${o.ecrUri.split('/')[0]}
cd /opt/octupus && docker compose pull && docker compose up -d
SCRIPT
chmod +x /opt/octupus/actualizar.sh
${o.iniciarApp ? '/opt/octupus/actualizar.sh' : '# Región secundaria: la app se arranca al hacer failover (docs/runbooks/failover.md)'}
`;
}
