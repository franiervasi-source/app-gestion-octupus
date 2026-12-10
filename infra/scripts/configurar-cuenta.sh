#!/bin/bash
# Configuración inicial de la cuenta de AWS. Se corre una sola vez en CloudShell.
# 1) Presupuesto de 10 USD/mes con avisos por email.
# 2) Rol para que GitHub Actions despliegue sin claves (OIDC), solo desde este repo.
# 3) Tope duro: el rol de despliegue no puede tocar el presupuesto ni sus límites, y
#    si el gasto real llega a 10 USD, AWS le aplica un freno que le impide crear recursos nuevos.
#    Subir el tope requiere autorización explícita de Juan Ignacio (juanignacio@octupus.com).
set -euo pipefail
EMAIL=juanignacio@octupus.com
REPO=franiervasi-source/app-gestion-octupus
# GitHub ahora identifica el repo también con sus números internos (dueño@id/repo@id)
REPO_ID=franiervasi-source@367039081/app-gestion-octupus@1490130993
TOPE=10
CUENTA=$(aws sts get-caller-identity --query Account --output text)

echo "== Proveedor OIDC de GitHub"
aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com >/dev/null 2>&1 || echo "(ya existía)"

echo "== Rol de despliegue"
cat > /tmp/confianza.json <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"arn:aws:iam::$CUENTA:oidc-provider/token.actions.githubusercontent.com"},"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{"token.actions.githubusercontent.com:aud":"sts.amazonaws.com"},"StringLike":{"token.actions.githubusercontent.com:sub":["repo:$REPO:ref:refs/heads/main","repo:$REPO:environment:produccion","repo:$REPO:environment:desarrollo","repo:$REPO_ID:ref:refs/heads/main","repo:$REPO_ID:environment:produccion","repo:$REPO_ID:environment:desarrollo"]}}}]}
JSON
aws iam create-role --role-name octupus-github-despliegue --assume-role-policy-document file:///tmp/confianza.json --max-session-duration 3600 >/dev/null 2>&1 || aws iam update-assume-role-policy --role-name octupus-github-despliegue --policy-document file:///tmp/confianza.json
aws iam attach-role-policy --role-name octupus-github-despliegue --policy-arn arn:aws:iam::aws:policy/AdministratorAccess

echo "== Límites que el rol de despliegue no puede saltear"
cat > /tmp/limites.json <<JSON
{"Version":"2012-10-17","Statement":[
 {"Sid":"NoTocarPresupuesto","Effect":"Deny","Action":["budgets:ModifyBudget","budgets:DeleteBudget*","budgets:UpdateBudgetAction","budgets:DeleteBudgetAction","budgets:ExecuteBudgetAction","budgets:CreateBudgetAction","budgets:UpdateNotification","budgets:DeleteNotification","budgets:DeleteSubscriber","budgets:UpdateSubscriber"],"Resource":"*"},
 {"Sid":"NoCambiarPlanNiFacturacion","Effect":"Deny","Action":["freetier:*","account:*","billing:Put*","billing:Update*","payments:*","purchase-orders:*","savingsplans:*","ec2:PurchaseReservedInstancesOffering","rds:PurchaseReservedDBInstancesOffering","lightsail:CreateBucket"],"Resource":"*"},
 {"Sid":"NoSacarseLosLimites","Effect":"Deny","Action":["iam:DeleteRolePolicy","iam:PutRolePolicy","iam:DetachRolePolicy","iam:AttachRolePolicy","iam:UpdateAssumeRolePolicy","iam:DeleteRole"],"Resource":["arn:aws:iam::$CUENTA:role/octupus-github-despliegue","arn:aws:iam::$CUENTA:role/octupus-freno-presupuesto"]}
]}
JSON
aws iam put-role-policy --role-name octupus-github-despliegue --policy-name limites-de-presupuesto --policy-document file:///tmp/limites.json

echo "== Freno: política que se aplica sola si se llega al tope"
cat > /tmp/freno.json <<JSON
{"Version":"2012-10-17","Statement":[{"Sid":"FrenoPorTopeDeGasto","Effect":"Deny","Action":["lightsail:Create*","lightsail:Allocate*","lightsail:Attach*","lightsail:Update*Bundle*","ec2:RunInstances","ec2:AllocateAddress","rds:Create*","rds:Restore*","s3:CreateBucket","cloudformation:CreateStack","cloudformation:ExecuteChangeSet"],"Resource":"*"}]}
JSON
FRENO_ARN=arn:aws:iam::$CUENTA:policy/octupus-freno-gasto
aws iam create-policy --policy-name octupus-freno-gasto --policy-document file:///tmp/freno.json >/dev/null 2>&1 || echo "(la política de freno ya existía)"

cat > /tmp/confianza-budgets.json <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"budgets.amazonaws.com"},"Action":"sts:AssumeRole"}]}
JSON
aws iam create-role --role-name octupus-freno-presupuesto --assume-role-policy-document file:///tmp/confianza-budgets.json >/dev/null 2>&1 || echo "(el rol de freno ya existía)"
cat > /tmp/permisos-freno.json <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["iam:AttachRolePolicy","iam:DetachRolePolicy"],"Resource":"arn:aws:iam::$CUENTA:role/octupus-github-despliegue","Condition":{"ArnEquals":{"iam:PolicyARN":"$FRENO_ARN"}}}]}
JSON
aws iam put-role-policy --role-name octupus-freno-presupuesto --policy-name aplicar-freno --policy-document file:///tmp/permisos-freno.json

echo "== Presupuesto de $TOPE USD/mes (sin descontar créditos, para ver el gasto real)"
cat > /tmp/presupuesto.json <<JSON
{"BudgetName":"octupus-tope-$TOPE-usd","BudgetLimit":{"Amount":"$TOPE","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST","CostTypes":{"IncludeCredit":false,"IncludeRefund":false}}
JSON
cat > /tmp/avisos.json <<JSON
[
 {"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"$EMAIL"}]},
 {"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"$EMAIL"}]},
 {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"$EMAIL"}]},
 {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"$EMAIL"}]}
]
JSON
aws budgets create-budget --account-id $CUENTA --budget file:///tmp/presupuesto.json --notifications-with-subscribers file:///tmp/avisos.json 2>/dev/null || echo "(el presupuesto ya existía)"

echo "== Acción automática: al llegar al tope real, se frena el rol de despliegue"
sleep 10
aws budgets create-budget-action --account-id $CUENTA --budget-name octupus-tope-$TOPE-usd \
  --notification-type ACTUAL --action-type APPLY_IAM_POLICY \
  --action-threshold ActionThresholdValue=100,ActionThresholdType=PERCENTAGE \
  --definition "IamActionDefinition={PolicyArn=$FRENO_ARN,Roles=[octupus-github-despliegue]}" \
  --execution-role-arn arn:aws:iam::$CUENTA:role/octupus-freno-presupuesto \
  --approval-model AUTOMATIC \
  --subscribers SubscriptionType=EMAIL,Address=$EMAIL >/dev/null 2>&1 || echo "(la acción ya existía)"

echo
echo "LISTO"
echo "Rol para GitHub: arn:aws:iam::$CUENTA:role/octupus-github-despliegue"
aws budgets describe-budgets --account-id $CUENTA --query 'Budgets[].[BudgetName,BudgetLimit.Amount]' --output text
aws budgets describe-budget-actions-for-account --account-id $CUENTA --query 'Actions[].[BudgetName,Status,ActionThreshold.ActionThresholdValue]' --output text
