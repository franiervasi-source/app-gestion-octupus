#!/bin/bash
# Script de arranque (user data) de un servidor Lightsail. Recibe ROL, ACTIVACION_ID, ACTIVACION_CODIGO y REGION_SSM.
# Primero registra el servidor en Systems Manager (así GitHub puede publicar y se puede diagnosticar sin SSH),
# después instala Docker, la memoria de intercambio y el resto. Todo queda en /var/log/octupus-arranque.log.
set -euo pipefail
exec > >(tee -a /var/log/octupus-arranque.log) 2>&1
echo "== $(date -Is) arranque de $ROL"
export DEBIAN_FRONTEND=noninteractive
# En el primer arranque Ubuntu suele tener apt ocupado (cloud-init, actualizaciones automáticas): se espera hasta 15 minutos
APT="apt-get -o DPkg::Lock::Timeout=900 -y -qq"
reintentar() { local i; for i in 1 2 3 4 5 6 7 8 9 10; do "$@" && return 0; echo "falló ($i): $*"; sleep 30; done; return 1; }

echo "== Agente de Systems Manager"
snap remove amazon-ssm-agent >/dev/null 2>&1 || true
reintentar curl -fsSL "https://s3.amazonaws.com/ec2-downloads-windows/SSMAgent/latest/debian_amd64/amazon-ssm-agent.deb" -o /tmp/ssm.deb
# apt (no dpkg) para esperar el bloqueo que tiene Ubuntu en el primer arranque
reintentar $APT install /tmp/ssm.deb >/dev/null
systemctl stop amazon-ssm-agent || true
reintentar amazon-ssm-agent -register -code "$ACTIVACION_CODIGO" -id "$ACTIVACION_ID" -region "$REGION_SSM" -y
systemctl enable --now amazon-ssm-agent
mkdir -p /etc/octupus /opt/octupus/respaldos && echo "$ROL" > /etc/octupus/rol && echo "$REGION_SSM" > /etc/octupus/region-parametros

echo "== Memoria de intercambio"
[ -f /swapfile ] || { fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; }
sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/90-octupus.conf

echo "== Docker y herramientas"
reintentar $APT update
reintentar $APT install docker.io docker-compose-v2 unzip curl jq openssl >/dev/null
reintentar curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/aws.zip
unzip -qo /tmp/aws.zip -d /tmp && /tmp/aws/install --update
chown 999:999 /opt/octupus/respaldos
touch /etc/octupus/listo
echo "== $(date -Is) listo"
