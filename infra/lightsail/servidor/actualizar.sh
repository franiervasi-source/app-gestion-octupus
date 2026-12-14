#!/bin/bash
# Actualiza este servidor a la versión publicada. Lo corre GitHub (por SSM) en cada publicación,
# y también el arranque del servidor. Sirve para los dos roles: principal y respaldo.
set -euo pipefail
# Systems Manager corre los comandos con umask 077: sin esto los archivos que leen los contenedores quedan solo para root
umask 022
ROL=$(cat /etc/octupus/rol)                 # principal | respaldo
AWS_REGION=$(cat /etc/octupus/region-parametros); export AWS_REGION
cd /opt/octupus
p() { aws ssm get-parameter --with-decryption --name "/octupus/$1" --query Parameter.Value --output text; }
VERSION=$(p produccion/version)
VERSION_DEV=$(p desarrollo/version)
ECR=$(p ecr)
DOMINIO=$(p produccion/dominio); DOMINIO_DEV=$(p desarrollo/dominio)
IP_PRINCIPAL=$(p ip-principal); IP_RESPALDO=$(p ip-respaldo)

aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "${ECR%%/*}" >/dev/null
docker pull -q "$ECR:$VERSION" >/dev/null
[ "$ROL" = respaldo ] && docker pull -q "$ECR:$VERSION_DEV" >/dev/null
# Los scripts del servidor viajan dentro de la imagen de la app: así quedan versionados con ella
docker rm -f extraer >/dev/null 2>&1 || true
docker create --name extraer "$ECR:$VERSION" >/dev/null && rm -rf servidor && docker cp extraer:/app/servidor ./servidor && docker rm extraer >/dev/null

umask 077
cat > .env <<ENV
VERSION=$VERSION
IMAGEN=$ECR:$VERSION
IMAGEN_DEV=$ECR:$VERSION_DEV
VERSION_DEV=$VERSION_DEV
DOMINIO=$DOMINIO
DOMINIO_DEV=$DOMINIO_DEV
IP_PRINCIPAL=$IP_PRINCIPAL
IP_RESPALDO=$IP_RESPALDO
DB_CLAVE=$(p produccion/DB_CLAVE)
DB_CLAVE_DEV=$(p desarrollo/DB_CLAVE)
REPLICADOR_CLAVE=$(p produccion/REPLICADOR_CLAVE)
SESSION_SECRET=$(p produccion/SESSION_SECRET)
MFA_ENCRYPTION_KEY=$(p produccion/MFA_ENCRYPTION_KEY)
SESSION_SECRET_DEV=$(p desarrollo/SESSION_SECRET)
MFA_ENCRYPTION_KEY_DEV=$(p desarrollo/MFA_ENCRYPTION_KEY)
MAIL_FROM='$(p produccion/MAIL_FROM)'
MAIL_FROM_DEV='$(p desarrollo/MAIL_FROM)'
ENV

# La app manda los códigos de ingreso con SES usando las credenciales temporales del servidor, que el agente
# de Systems Manager renueva en /root/.aws/credentials. Se copian para el usuario de la app (node, 1000) cada 10 minutos.
install -d -o 1000 -g 1000 -m 755 aws && install -o 1000 -g 1000 -m 600 /root/.aws/credentials aws/credentials
printf '%s\n' '*/10 * * * * root install -o 1000 -g 1000 -m 600 /root/.aws/credentials /opt/octupus/aws/credentials' > /etc/cron.d/octupus-credenciales

# Certificado propio para cifrar la replicación entre los dos servidores
if [ ! -f tls/servidor.key ]; then
  mkdir -p tls && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=octupus-db" -keyout tls/servidor.key -out tls/servidor.crt 2>/dev/null
fi
# PostgreSQL (usuario 999 en la imagen oficial) tiene que poder entrar a la carpeta y leer el certificado
chown -R 999:999 tls && chmod 755 tls && chmod 644 tls/servidor.crt && chmod 600 tls/servidor.key

cp "servidor/compose.$ROL.yml" compose.yml
cp "servidor/Caddyfile.$ROL" Caddyfile
if [ "$ROL" = respaldo ] && [ -f /opt/octupus/respaldos/PROMOVIDO ]; then
  # Este servidor ya tomó el lugar del principal: además del desarrollo, sirve producción
  docker compose --profile promovido up -d --remove-orphans
else
  docker compose up -d --remove-orphans
fi
docker image prune -af --filter "until=72h" >/dev/null 2>&1 || true
echo "Servidor $ROL actualizado a $VERSION"

# Servicios del host: vigía en el respaldo, cerco en el principal
ZONA_DNS=$(p zona-dns); SNS=$(p avisos-sns)
if [ "$ROL" = respaldo ]; then
  cat > /etc/systemd/system/octupus-vigia.service <<UNIT
[Unit]
Description=Octupus: promueve este servidor si el principal deja de responder
After=docker.service
[Service]
Environment=AWS_REGION=$AWS_REGION ZONA_DNS=$ZONA_DNS MARCA=/opt/octupus/respaldos/PROMOVIDO
Environment="CHEQUEO_PRINCIPAL=curl -fsS --max-time 10 --resolve $DOMINIO:443:$IP_PRINCIPAL https://$DOMINIO/api/salud"
Environment="PROMOVER=docker compose -f /opt/octupus/compose.yml exec -T replica pg_ctl promote -D /var/lib/postgresql/data/pgdata -w"
Environment="ARRANCAR_APP=cd /opt/octupus && docker compose --profile promovido up -d app-produccion"
Environment="APUNTAR_DNS=bash /opt/octupus/servidor/scripts/apuntar-dns.sh $DOMINIO $IP_RESPALDO"
Environment="AVISAR=aws sns publish --topic-arn $SNS --subject 'Octupus: cambio al servidor de respaldo' --message"
ExecStart=/bin/bash /opt/octupus/servidor/scripts/vigia.sh
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload && systemctl enable octupus-vigia >/dev/null 2>&1 && systemctl restart octupus-vigia
else
  cat > /etc/systemd/system/octupus-cerco.service <<UNIT
[Unit]
Description=Octupus: apaga el principal si el dominio ya apunta al respaldo
[Service]
Type=oneshot
Environment=AWS_REGION=$AWS_REGION ZONA_DNS=$ZONA_DNS DOMINIO=$DOMINIO IP_PRINCIPAL=$IP_PRINCIPAL
ExecStart=/bin/bash /opt/octupus/servidor/scripts/cerco-principal.sh
UNIT
  cat > /etc/systemd/system/octupus-cerco.timer <<UNIT
[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload && systemctl enable --now octupus-cerco.timer >/dev/null 2>&1
fi
