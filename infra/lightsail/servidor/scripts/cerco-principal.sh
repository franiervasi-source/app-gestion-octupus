#!/bin/bash
# Corre cada minuto en el servidor principal. Si el dominio ya no apunta a este servidor
# (porque el respaldo tomó su lugar), apaga la app y la base para que nunca escriban los dos a la vez.
set -uo pipefail
zona="${ZONA_DNS:-ninguna}"; [ "$zona" = "ninguna" ] && exit 0
actual=$(aws lightsail get-domain --region us-east-1 --domain-name "$zona" --query "domain.domainEntries[?name=='$DOMINIO' && type=='A'].target | [0]" --output text 2>/dev/null) || exit 0
if [ -n "$actual" ] && [ "$actual" != "None" ] && [ "$actual" != "$IP_PRINCIPAL" ]; then
  echo "$(date -u +%FT%TZ) el dominio apunta a $actual: este servidor dejó de ser el principal, se apaga"
  cd /opt/octupus && docker compose stop app db
fi
