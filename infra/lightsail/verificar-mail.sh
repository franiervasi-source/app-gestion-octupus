#!/bin/bash
# Verifica en SES (us-east-1) un mail de la empresa para que reciba los códigos de ingreso mientras el dominio
# octupus.com no esté verificado con DKIM. Sin costo: SES cobra por mail enviado, no por dirección.
# Lo corre el flujo "Verificar mail" de GitHub. A la persona le llega un mail de Amazon con un link para confirmar.
set -euo pipefail
R1=us-east-1
EMAIL=$(echo "${EMAIL:?falta el mail}" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')
[[ "$EMAIL" =~ ^[a-z0-9._%+-]+@octupus\.com$ ]] || { echo "Solo mails de octupus.com: $EMAIL"; exit 1; }
if aws sesv2 get-email-identity --region $R1 --email-identity "$EMAIL" >/dev/null 2>&1; then
  echo "$EMAIL ya estaba dado de alta en SES"
else
  aws sesv2 create-email-identity --region $R1 --email-identity "$EMAIL" >/dev/null
  echo "$EMAIL dado de alta en SES: le llega un mail de Amazon con un link para confirmar"
fi
echo "Estado: $(aws sesv2 get-email-identity --region $R1 --email-identity "$EMAIL" --query VerificationStatus --output text)"
