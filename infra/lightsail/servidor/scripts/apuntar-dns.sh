#!/bin/bash
# Apunta el registro A del dominio a una IP, en la zona DNS de Lightsail (gratis).
# Uso: apuntar-dns.sh dominio ip. Si el dominio no está en Lightsail (dirección provisoria), avisa y sale bien.
set -euo pipefail
dominio="$1"; ip="$2"; zona="${ZONA_DNS:-}"
if [ -z "$zona" ] || [ "$zona" = "ninguna" ]; then echo "Sin zona DNS administrada: cambiar el DNS a mano hacia $ip"; exit 0; fi
id=$(aws lightsail get-domain --region us-east-1 --domain-name "$zona" --query "domain.domainEntries[?name=='$dominio' && type=='A'].id | [0]" --output text)
aws lightsail update-domain-entry --region us-east-1 --domain-name "$zona" --domain-entry "id=$id,name=$dominio,target=$ip,type=A" >/dev/null
echo "DNS: $dominio → $ip"
