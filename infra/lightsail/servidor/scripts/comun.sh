#!/bin/bash
# Funciones comunes. Variables esperadas (con valores por defecto para los contenedores):
#   PRINCIPAL_HOST, PRINCIPAL_PUERTO, REPLICADOR_CLAVE, PGDATA, DIR_RESPALDOS
set -euo pipefail
: "${PRINCIPAL_PUERTO:=5432}"
: "${DIR_RESPALDOS:=/respaldos}"
: "${SLOT_REPLICA:=replica_respaldo}"
: "${SLOT_ARCHIVO:=archivo_wal}"
registro() { echo "$(date -u +%FT%TZ) $*"; }
conexion_principal() { echo "host=${PRINCIPAL_HOST} port=${PRINCIPAL_PUERTO} user=replicador password=${REPLICADOR_CLAVE} sslmode=${SSLMODE:-require} application_name=$1"; }
