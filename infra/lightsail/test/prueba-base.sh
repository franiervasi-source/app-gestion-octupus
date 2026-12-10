#!/bin/bash
# Prueba de punta a punta de los scripts de la base, con PostgreSQL 16 real y sin Docker:
# réplica en vivo, archivo continuo de WAL, copia diaria, restauración a un momento y promoción por el vigía.
# Uso (como usuario postgres): bash test/prueba-base.sh
set -euo pipefail
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}; export PATH="$BIN:$PATH"
S="$(cd "$(dirname "$0")/../servidor/scripts" && pwd)"
T=$(mktemp -d /tmp/prueba-base.XXXX); RECEPTOR=""
limpiar() {
  for d in a b r; do pg_ctl -D "$T/$d" stop -m i >/dev/null 2>&1 || true; done
  [ -n "$RECEPTOR" ] && pkill -P "$RECEPTOR" 2>/dev/null; [ -n "$RECEPTOR" ] && kill "$RECEPTOR" 2>/dev/null
  pkill -f "pg_receivewal.*$T" 2>/dev/null || true
  rm -rf "$T"
}
trap limpiar EXIT
ok() { echo "  ✔ $*"; }; falla() { echo "  ✘ $*"; exit 1; }
q() { psql -X -qAt -h /tmp -p "$1" -d postgres -c "$2"; }

echo "1. Principal"
initdb -D "$T/a" -U postgres -A trust >/dev/null
grep -v '^ssl' "$(dirname "$0")/../servidor/postgres/principal.conf" >> "$T/a/postgresql.conf"
echo "port = 5440
unix_socket_directories = '/tmp'" >> "$T/a/postgresql.conf"
echo "host replication replicador 127.0.0.1/32 scram-sha-256
host all replicador 127.0.0.1/32 scram-sha-256" >> "$T/a/pg_hba.conf"
pg_ctl -D "$T/a" -l "$T/a.log" start -w >/dev/null
q 5440 "CREATE ROLE replicador WITH REPLICATION LOGIN PASSWORD 'clave-de-prueba'; CREATE TABLE movimientos (id serial primary key, detalle text, creado timestamptz default clock_timestamp()); INSERT INTO movimientos (detalle) VALUES ('inicial');"
ok "principal arriba con datos"

export PRINCIPAL_HOST=127.0.0.1 PRINCIPAL_PUERTO=5440 REPLICADOR_CLAVE=clave-de-prueba SSLMODE=disable DIR_RESPALDOS="$T/resp"

echo "2. Réplica en vivo"
PGDATA="$T/b" bash "$S/iniciar-replica.sh" >/dev/null
printf "port = 5441\nunix_socket_directories = '/tmp'\n" >> "$T/b/postgresql.auto.conf"
pg_ctl -D "$T/b" -l "$T/b.log" start -w >/dev/null
q 5440 "INSERT INTO movimientos (detalle) VALUES ('después de armar la réplica')"
sleep 2
[ "$(q 5441 'select count(*) from movimientos')" = 2 ] && ok "la réplica ve los cambios en vivo" || falla "la réplica no tiene los datos"
[ "$(q 5441 'select pg_is_in_recovery()')" = t ] && ok "la réplica es de solo lectura" || falla "la réplica acepta escrituras"
PGDATA="$T/b" bash "$S/iniciar-replica.sh" | grep -q "ya existe" && ok "volver a correrlo no rompe nada"

echo "3. Archivo continuo de WAL y copia diaria"
bash "$S/recibir-wal.sh" > "$T/receptor.log" 2>&1 & RECEPTOR=$!
sleep 2
bash "$S/respaldo-base.sh" >/dev/null
[ -f "$T"/resp/base/*/COMPLETA ] && ok "copia completa guardada" || falla "no hay copia completa"
q 5440 "INSERT INTO movimientos (detalle) SELECT 'dato bueno ' || g FROM generate_series(1, 50) g"
sleep 1.5
MOMENTO=$(q 5440 "select to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'")
sleep 1.5
q 5440 "DELETE FROM movimientos; INSERT INTO movimientos (detalle) VALUES ('error: alguien borró todo')"
q 5440 "SELECT pg_switch_wal()" >/dev/null; sleep 2
ls "$T/resp/wal" | grep -q '^0000' && ok "el WAL llega al servidor de respaldo" || falla "no llega WAL"

echo "4. Restaurar a un momento anterior al error"
bash "$S/restaurar-a-momento.sh" "$MOMENTO" "$T/r" >/dev/null
echo "port = 5442" >> "$T/r/postgresql.auto.conf"
pg_ctl -D "$T/r" -l "$T/r.log" start -w -t 60 >/dev/null
for i in $(seq 1 30); do [ "$(q 5442 'select pg_is_in_recovery()')" = f ] && break; sleep 1; done
n=$(q 5442 "select count(*) from movimientos where detalle like 'dato bueno%'")
e=$(q 5442 "select count(*) from movimientos where detalle like 'error%'")
[ "$n" = 50 ] && [ "$e" = 0 ] && ok "restaurada al momento exacto: 50 datos buenos, sin el borrado" || falla "restauración incorrecta (buenos=$n errores=$e)"
pg_ctl -D "$T/r" stop -m f >/dev/null

echo "5. Caída del principal y promoción automática"
pg_ctl -D "$T/a" stop -m i >/dev/null
CHEQUEO_PRINCIPAL="pg_isready -q -h 127.0.0.1 -p 5440" PROMOVER="pg_ctl -D $T/b promote -w" ARRANCAR_APP="touch $T/app-arrancada" APUNTAR_DNS="touch $T/dns-cambiado" AVISAR="echo" \
  INTERVALO=1 FALLOS_MAX=3 MARCA="$T/PROMOVIDO" timeout 30 bash "$S/vigia.sh" > "$T/vigia.log"
[ "$(q 5441 'select pg_is_in_recovery()')" = f ] && ok "la réplica pasó a ser la principal" || falla "no se promovió"
q 5441 "INSERT INTO movimientos (detalle) VALUES ('cargado después de la caída')" && ok "acepta escrituras"
[ -f "$T/app-arrancada" ] && [ -f "$T/dns-cambiado" ] && ok "arrancó la app y cambió el dominio" || falla "faltó arrancar la app o cambiar el DNS"
grep -q "pasó a ser el principal" "$T/vigia.log" && ok "mandó el aviso"
[ "$(q 5441 'select count(*) from movimientos')" = 2 ] && ok "no se perdió ningún dato confirmado" || falla "se perdieron datos"
echo "TODAS LAS PRUEBAS PASARON"
