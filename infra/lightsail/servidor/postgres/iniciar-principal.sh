#!/bin/bash
# Se ejecuta una sola vez, al crear la base del principal (docker-entrypoint-initdb.d).
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" -c "CREATE ROLE replicador WITH REPLICATION LOGIN PASSWORD '${REPLICADOR_CLAVE}';"
# Solo el servidor de respaldo (su IP fija) puede replicar, y siempre por TLS
echo "hostssl replication replicador ${IP_RESPALDO}/32 scram-sha-256" >> "$PGDATA/pg_hba.conf"
echo "hostssl all replicador ${IP_RESPALDO}/32 scram-sha-256" >> "$PGDATA/pg_hba.conf"
