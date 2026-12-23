#!/bin/bash
# Dominio propio de la app en la zona DNS de Lightsail (sin costo: hasta 6 zonas y 3 millones de consultas por mes).
# Lo corre el flujo "Dominio propio" de GitHub con el rol octupus-github-despliegue.
#   paso=zona     crea la zona (p. ej. gestion.octupus.com) y sus registros A, y muestra los 4 NS para cargar en el
#                 DNS del dominio padre. No cambia nada para los usuarios: la app sigue en la dirección provisoria.
#   paso=activar  con los NS ya cargados (lo verifica), pasa producción y desarrollo a la dirección nueva.
#                 Después hay que publicar (flujo Desplegar) para que los servidores tomen el dominio y su certificado.
set -euo pipefail
R1=us-east-1
ZONA=${ZONA:?falta la zona, p. ej. gestion.octupus.com}
PASO=${PASO:?falta el paso: zona o activar}
ps() { aws ssm get-parameter --region $R1 --name "/octupus/$1" --query Parameter.Value --output text 2>/dev/null || true; }
put() { aws ssm put-parameter --region $R1 --name "/octupus/$1" --type String --value "$2" --overwrite >/dev/null; }
IP1=$(ps ip-principal); IP2=$(ps ip-respaldo)
[ -n "$IP1" ] && [ -n "$IP2" ] || { echo "No están las IPs de los servidores en /octupus/ip-*"; exit 1; }

registro_a() { # nombre ip
  local id
  id=$(aws lightsail get-domain --region $R1 --domain-name "$ZONA" --query "domain.domainEntries[?name=='$1' && type=='A'].id | [0]" --output text)
  if [ "$id" = "None" ] || [ -z "$id" ]; then
    aws lightsail create-domain-entry --region $R1 --domain-name "$ZONA" --domain-entry "name=$1,target=$2,type=A" >/dev/null
  else
    aws lightsail update-domain-entry --region $R1 --domain-name "$ZONA" --domain-entry "id=$id,name=$1,target=$2,type=A" >/dev/null
  fi
  echo "  A  $1 → $2"
}

case "$PASO" in
  zona)
    aws lightsail get-domain --region $R1 --domain-name "$ZONA" >/dev/null 2>&1 || aws lightsail create-domain --region $R1 --domain-name "$ZONA" >/dev/null
    echo "== Registros de la zona $ZONA"
    registro_a "$ZONA" "$IP1"
    registro_a "dev.$ZONA" "$IP2"
    echo
    echo "== Para cargar en el DNS de ${ZONA#*.} (4 registros NS, nombre: ${ZONA%%.*})"
    aws lightsail get-domain --region $R1 --domain-name "$ZONA" --query "domain.domainEntries[?type=='NS'].target" --output text | tr '\t' '\n' | sort -u | sed "s/^/  NS  $ZONA → /"
    ;;
  activar)
    ns=$(dig +short NS "$ZONA" @8.8.8.8 | grep -ci awsdns || true)
    [ "$ns" -ge 1 ] || { echo "Los NS de $ZONA todavía no apuntan a Lightsail: revisar que estén cargados en el DNS de ${ZONA#*.} (puede tardar unas horas)"; exit 1; }
    a=$(dig +short "$ZONA" @8.8.8.8 | tail -1)
    [ "$a" = "$IP1" ] || { echo "$ZONA resuelve a '$a' y no a $IP1: esperar a que se propague"; exit 1; }
    put produccion/dominio "$ZONA"; put desarrollo/dominio "dev.$ZONA"; put zona-dns "$ZONA"
    echo "Listo: producción en https://$ZONA y desarrollo en https://dev.$ZONA. Falta publicar (Desplegar) en los dos entornos."
    ;;
  *) echo "Paso desconocido: $PASO"; exit 1 ;;
esac
