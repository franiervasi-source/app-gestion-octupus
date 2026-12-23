#!/bin/bash
# Prueba de infra/lightsail/verificar-mail.sh con aws simulado (no toca AWS).
set -euo pipefail
S=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
ok() { echo "ok - $1"; }
mal() { echo "MAL - $1"; exit 1; }
mkdir -p "$T/bin"
cat > "$T/bin/aws" <<'AWS'
#!/bin/bash
echo "$*" >> "$LLAMADAS"
case "$2" in
  get-email-identity) for a in "$@"; do [ -f "$ALTAS/$a" ] && { [ "${*: -1}" = text ] && echo PENDING; exit 0; }; done; exit 254 ;;
  create-email-identity) touch "$ALTAS/${*: -1}" ;;
esac
AWS
chmod +x "$T/bin/aws"; mkdir -p "$T/altas"
export PATH="$T/bin:$PATH" LLAMADAS="$T/llamadas" ALTAS="$T/altas"
EMAIL=" MelFera@octupus.com " bash "$S/verificar-mail.sh" > "$T/1.log"
grep -q "create-email-identity --region us-east-1 --email-identity melfera@octupus.com" "$T/llamadas" && ok "da de alta el mail en minúsculas" || mal "no dio de alta"
grep -q "Estado: PENDING" "$T/1.log" && ok "muestra el estado" || mal "estado"
EMAIL=melfera@octupus.com bash "$S/verificar-mail.sh" > "$T/2.log"
grep -q "ya estaba" "$T/2.log" && [ "$(grep -c create-email-identity "$T/llamadas")" = 1 ] && ok "no lo da de alta dos veces" || mal "duplicó el alta"
if EMAIL=alguien@gmail.com bash "$S/verificar-mail.sh" > "$T/3.log" 2>&1; then mal "aceptó un mail de afuera"; fi
grep -q "Solo mails de octupus.com" "$T/3.log" && ok "rechaza mails de otros dominios" || mal "mensaje de dominio"
echo "Verificar mail: todo bien"
