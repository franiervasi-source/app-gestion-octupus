#!/bin/bash
# Arma la réplica en vivo: copia la base del principal y la deja siguiendo cada cambio.
# Si PGDATA ya tiene datos, no hace nada (se puede correr en cada arranque).
source "$(dirname "$0")/comun.sh"
if [ -s "$PGDATA/PG_VERSION" ]; then registro "La réplica ya existe en $PGDATA"; exit 0; fi
registro "Copiando la base del principal ${PRINCIPAL_HOST}…"
mkdir -p "$PGDATA" && chmod 700 "$PGDATA"
psql "$(conexion_principal crear_slot) dbname=postgres replication=database" -c "SELECT pg_create_physical_replication_slot('${SLOT_REPLICA}') WHERE NOT EXISTS (SELECT 1 FROM pg_replication_slots WHERE slot_name='${SLOT_REPLICA}')" >/dev/null 2>&1 || true
pg_basebackup -d "$(conexion_principal copia_inicial)" -D "$PGDATA" -X stream -S "$SLOT_REPLICA" -R --checkpoint=fast
# -R deja standby.signal y primary_conninfo; agregamos el nombre de la réplica
echo "primary_slot_name = '${SLOT_REPLICA}'" >> "$PGDATA/postgresql.auto.conf"
registro "Réplica lista"
