#!/bin/bash
# Script de arranque (user data) de un servidor Lightsail. Recibe ROL, ACTIVACION_ID, ACTIVACION_CODIGO y REGION_SSM.
# Instala Docker, el agente de SSM (para que GitHub publique versiones sin SSH ni claves),
# memoria de intercambio y el vigía (solo en el respaldo).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/90-octupus.conf
apt-get update -qq && apt-get install -y -qq docker.io docker-compose-v2 unzip curl jq openssl >/dev/null
curl -sSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/aws.zip && unzip -q /tmp/aws.zip -d /tmp && /tmp/aws/install
snap remove amazon-ssm-agent >/dev/null 2>&1 || true
curl -sSL "https://s3.amazonaws.com/ec2-downloads-windows/SSMAgent/latest/debian_amd64/amazon-ssm-agent.deb" -o /tmp/ssm.deb && dpkg -i /tmp/ssm.deb >/dev/null
systemctl stop amazon-ssm-agent
amazon-ssm-agent -register -code "$ACTIVACION_CODIGO" -id "$ACTIVACION_ID" -region "$REGION_SSM" -y
systemctl enable --now amazon-ssm-agent
mkdir -p /etc/octupus /opt/octupus/respaldos && echo "$ROL" > /etc/octupus/rol && echo "$REGION_SSM" > /etc/octupus/region-parametros
chown 999:999 /opt/octupus/respaldos
