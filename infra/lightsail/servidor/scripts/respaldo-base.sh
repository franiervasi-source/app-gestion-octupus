#!/bin/bash
# Copia completa diaria de la base del principal. Conserva DIAS_RETENCION días de copias y de WAL.
source "$(dirname "$0")/comun.sh"
: "${DIAS_RETENCION:=7}"
destino="$DIR_RESPALDOS/base/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$destino"
registro "Copia completa en $destino"
pg_basebackup -d "$(conexion_principal respaldo_diario)" -D "$destino" -Ft -z -X none --checkpoint=fast
touch "$destino/COMPLETA"
# Retención: borra copias viejas y el WAL anterior a la copia más vieja que se conserva
mapfile -t copias < <(ls -1d "$DIR_RESPALDOS"/base/*/ 2>/dev/null | sort)
sobran=$(( ${#copias[@]} - DIAS_RETENCION ))
for ((i = 0; i < sobran; i++)); do rm -rf "${copias[$i]}"; registro "Borrada copia vieja ${copias[$i]}"; done
mas_vieja=$(ls -1d "$DIR_RESPALDOS"/base/*/ | sort | head -1)
if [ -n "$mas_vieja" ]; then
  find "$DIR_RESPALDOS/wal" -type f ! -newer "$mas_vieja/COMPLETA" -mmin +60 -name '0000*' -delete 2>/dev/null || true
fi
registro "Copia completa terminada"
