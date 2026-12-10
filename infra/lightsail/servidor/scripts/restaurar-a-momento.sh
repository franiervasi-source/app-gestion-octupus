#!/bin/bash
# Restaura la base a un momento exacto (por ejemplo, un minuto antes de un error) en un directorio nuevo.
# Uso: restaurar-a-momento.sh "2027-03-15 14:05:00+00" /ruta/destino
source "$(dirname "$0")/comun.sh"
momento="$1"; destino="$2"
copia=$(for d in $(ls -1d "$DIR_RESPALDOS"/base/*/ | sort -r); do
  # la copia más nueva que empezó antes del momento pedido
  ts=$(basename "$d"); f="${ts:0:4}-${ts:4:2}-${ts:6:2} ${ts:9:2}:${ts:11:2}:${ts:13:2}+00"
  if [ "$(date -d "$f" +%s)" -le "$(date -d "$momento" +%s)" ] && [ -f "$d/COMPLETA" ]; then echo "$d"; break; fi
done)
[ -n "$copia" ] || { echo "No hay una copia anterior a $momento" >&2; exit 1; }
registro "Restaurando desde $copia hasta $momento"
mkdir -p "$destino" && chmod 700 "$destino"
tar -xzf "$copia/base.tar.gz" -C "$destino"
cat >> "$destino/postgresql.auto.conf" <<CONF
restore_command = 'f=$DIR_RESPALDOS/wal/%f; [ -f \$f ] && cp \$f %p || ([ -f \$f.partial ] && cp \$f.partial %p)'
recovery_target_time = '$momento'
recovery_target_action = 'promote'
CONF
touch "$destino/recovery.signal"
rm -f "$destino/standby.signal"
registro "Listo. Arrancá PostgreSQL sobre $destino: aplica los cambios hasta $momento y queda abierta."
