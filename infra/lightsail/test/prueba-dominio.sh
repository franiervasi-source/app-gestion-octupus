#!/bin/bash
# Prueba de infra/lightsail/dominio.sh con aws y dig simulados (no toca AWS).
set -euo pipefail
S=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
ok() { echo "ok - $1"; }
mal() { echo "MAL - $1"; exit 1; }
mkdir -p "$T/bin" "$T/estado"
# aws simulado: guarda parámetros y registros en archivos y anota cada llamada
cat > "$T/bin/aws" <<'AWS'
#!/bin/bash
E=$ESTADO; echo "$*" >> "$E/llamadas"
arg() { local k=$1; shift; while [ $# -gt 0 ]; do [ "$1" = "$k" ] && { echo "$2"; return; }; shift; done; }
case "$1 $2" in
  "ssm get-parameter") n=$(arg --name "$@"); f="$E/p${n//\//_}"; [ -f "$f" ] && cat "$f" || exit 255 ;;
  "ssm put-parameter") n=$(arg --name "$@"); arg --value "$@" > "$E/p${n//\//_}" ;;
  "lightsail get-domain")
    [ -f "$E/zona" ] || exit 254
    q=$(arg --query "$@")
    case "$q" in *NS*) printf 'ns-1.awsdns-01.com\tns-2.awsdns-02.net\tns-3.awsdns-03.org\tns-4.awsdns-04.co.uk\n' ;;
      *) n=$(echo "$q" | sed -n "s/.*name=='\([^']*\)'.*/\1/p"); grep -q "^$n " "$E/registros" 2>/dev/null && echo "id-$n" || echo None ;; esac ;;
  "lightsail create-domain") touch "$E/zona" ;;
  "lightsail create-domain-entry"|"lightsail update-domain-entry") d=$(arg --domain-entry "$@"); n=$(echo "$d" | sed -n 's/.*name=\([^,]*\).*/\1/p'); t=$(echo "$d" | sed -n 's/.*target=\([^,]*\).*/\1/p'); echo "$n $t" >> "$E/registros" ;;
  *) echo "llamada no esperada: $*" >&2; exit 1 ;;
esac
AWS
# dig simulado: NS y A según archivos
cat > "$T/bin/dig" <<'DIG'
#!/bin/bash
if [ "$2" = NS ]; then cat "$ESTADO/dig_ns" 2>/dev/null || true; else cat "$ESTADO/dig_a" 2>/dev/null || true; fi
DIG
chmod +x "$T/bin/aws" "$T/bin/dig"
export PATH="$T/bin:$PATH" ESTADO="$T/estado" ZONA=gestion.octupus.com
echo 1.2.3.4 > "$T/estado/p_octupus_ip-principal"; echo 5.6.7.8 > "$T/estado/p_octupus_ip-respaldo"

PASO=zona bash "$S/dominio.sh" > "$T/zona.log"
grep -q "lightsail create-domain --region us-east-1 --domain-name gestion.octupus.com" "$T/estado/llamadas" && ok "crea la zona" || mal "no creó la zona"
grep -q "^gestion.octupus.com 1.2.3.4$" "$T/estado/registros" && ok "apunta el dominio al principal" || mal "registro A de producción"
grep -q "^dev.gestion.octupus.com 5.6.7.8$" "$T/estado/registros" && ok "apunta dev al respaldo" || mal "registro A de desarrollo"
[ "$(grep -c '  NS  gestion.octupus.com → ns-' "$T/zona.log")" = 4 ] && ok "muestra los 4 NS" || mal "no mostró los NS"
[ ! -f "$T/estado/p_octupus_produccion_dominio" ] && ok "la zona sola no cambia la dirección de la app" || mal "cambió la dirección antes de tiempo"

PASO=zona bash "$S/dominio.sh" > /dev/null
[ "$(grep -c 'create-domain --region' "$T/estado/llamadas")" = 1 ] && ok "repetir el paso no crea otra zona" || mal "creó la zona dos veces"

if PASO=activar bash "$S/dominio.sh" > "$T/activar.log" 2>&1; then mal "activó sin NS cargados"; fi
grep -q "todavía no apuntan a Lightsail" "$T/activar.log" && ok "sin NS cargados no activa" || mal "mensaje sin NS"

echo "ns-1.awsdns-01.com." > "$T/estado/dig_ns"; echo 9.9.9.9 > "$T/estado/dig_a"
if PASO=activar bash "$S/dominio.sh" > "$T/activar.log" 2>&1; then mal "activó con el A mal"; fi
grep -q "no a 1.2.3.4" "$T/activar.log" && ok "espera a que el dominio resuelva al principal" || mal "mensaje de A"

echo 1.2.3.4 > "$T/estado/dig_a"
PASO=activar bash "$S/dominio.sh" > "$T/activar.log"
[ "$(cat "$T/estado/p_octupus_produccion_dominio")" = gestion.octupus.com ] && ok "producción pasa al dominio" || mal "dominio de producción"
[ "$(cat "$T/estado/p_octupus_desarrollo_dominio")" = dev.gestion.octupus.com ] && ok "desarrollo pasa a dev" || mal "dominio de desarrollo"
[ "$(cat "$T/estado/p_octupus_zona-dns")" = gestion.octupus.com ] && ok "el vigía usa la zona nueva" || mal "zona del vigía"
echo "Dominio propio: todo bien"
