#!/bin/bash
# Vigía del servidor de respaldo: si el principal no responde durante FALLOS_MAX chequeos seguidos,
# promueve la réplica, arranca la app y apunta el dominio a este servidor.
# Los comandos se pasan por variables para poder probarlo sin AWS:
#   CHEQUEO_PRINCIPAL  comando que devuelve 0 si el principal está sano
#   PROMOVER           comando que convierte la réplica en base principal
#   ARRANCAR_APP       comando que levanta la app en este servidor
#   APUNTAR_DNS        comando que cambia el dominio a la IP de este servidor
#   AVISAR             comando que recibe un texto y avisa (email)
set -uo pipefail
: "${INTERVALO:=30}" "${FALLOS_MAX:=6}" "${MARCA:=/respaldos/PROMOVIDO}"
fallos=0
log() { echo "$(date -u +%FT%TZ) vigía: $*"; }
while true; do
  if [ -f "$MARCA" ]; then log "este servidor ya es el principal"; exit 0; fi
  if bash -c "$CHEQUEO_PRINCIPAL" >/dev/null 2>&1; then
    [ "$fallos" -gt 0 ] && log "el principal volvió a responder"
    fallos=0
  else
    fallos=$((fallos + 1)); log "el principal no responde ($fallos/$FALLOS_MAX)"
    if [ "$fallos" -ge "$FALLOS_MAX" ]; then
      log "PROMOVIENDO este servidor a principal"
      bash -c "$PROMOVER" && touch "$MARCA" && bash -c "$ARRANCAR_APP" && bash -c "$APUNTAR_DNS"
      estado=$?
      bash -c "$AVISAR 'El servidor principal no respondió durante $((FALLOS_MAX * INTERVALO / 60)) minutos. El servidor de respaldo pasó a ser el principal (resultado: $estado).'" || true
      exit $estado
    fi
  fi
  sleep "$INTERVALO"
done
