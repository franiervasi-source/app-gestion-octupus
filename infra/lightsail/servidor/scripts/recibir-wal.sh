#!/bin/bash
# Recibe en vivo el registro de cambios (WAL) del principal y lo guarda en DIR_RESPALDOS/wal.
# Con esto más la copia diaria se puede restaurar la base a cualquier momento de los últimos días.
source "$(dirname "$0")/comun.sh"
mkdir -p "$DIR_RESPALDOS/wal"
until pg_receivewal -d "$(conexion_principal archivo_wal)" -D "$DIR_RESPALDOS/wal" -S "$SLOT_ARCHIVO" --create-slot --if-not-exists >/dev/null 2>&1; do sleep 1; done
while true; do
  pg_receivewal -d "$(conexion_principal archivo_wal)" -D "$DIR_RESPALDOS/wal" -S "$SLOT_ARCHIVO" --synchronous || true
  registro "Se cortó la recepción de WAL; reintento en 10 s"
  sleep 10
done
