# Costo mensual en AWS

**Tope: 10 USD por mes.** Lo fijó Juan Ignacio el 09/12/2026. Superarlo o modificar el presupuesto requiere su autorización explícita (ver `CLAUDE.md`). El presupuesto `octupus-tope-10-usd` avisa por email a juanignacio@octupus.com al 80 % y al 100 % (real y proyectado). Si el gasto real llega al 100 %, AWS frena el rol de despliegue para que no pueda crear recursos nuevos. El presupuesto mide el gasto sin descontar créditos.

## Diseño actual (Lightsail)

| Componente | USD por mes |
| --- | --- |
| Servidor principal `octupus-principal` (Lightsail 512 MB, us-east-1): app + PostgreSQL | 5,00 |
| Servidor de respaldo `octupus-respaldo` (Lightsail 512 MB, us-east-2): réplica en vivo, archivo de cambios, copia diaria, desarrollo y vigía | 5,00 |
| IPs fijas (asignadas a los servidores) | 0 |
| Tráfico (cada plan incluye 1 TB) | 0 |
| Secretos en Parameter Store estándar, Systems Manager para servidores propios (nivel estándar) | 0 |
| DNS en Lightsail | 0 |
| Avisos por email (SNS, hasta 1.000 por mes) | 0 |
| Códigos de ingreso por email (SES: 0,10 USD cada 1.000 mails; unos 600 por mes con 20 personas). Lo cubren los créditos; sin créditos llevaría el total a 10,06 y hace falta la autorización de Juan Ignacio | 0,06 |
| **Fijo** | **10,00** |
| Imágenes en ECR (5 versiones) y su descarga en cada publicación | centavos |

Precios de lista de AWS, sin impuestos. Los 100 USD de crédito de cuenta nueva cubren el gasto hasta que se terminen (vencen el 09/12/2027).

## Qué protege este diseño

- **Pérdida máxima de datos**: cada cambio de la base llega en vivo al servidor de respaldo, en otra región. Además, PostgreSQL cierra el registro de cambios al menos cada 5 minutos.
- **Errores humanos**: copia completa diaria y registro de cambios de los últimos 7 días, para volver la base a cualquier momento (`restaurar-a-momento.sh`).
- **Caída del principal**: el vigía del respaldo lo detecta en 3 minutos, promueve la réplica, levanta la app y cambia el DNS. Avisa por email.

## Qué se resignó frente a una base administrada por AWS (RDS)

Las actualizaciones de PostgreSQL y los respaldos los hacen nuestros scripts y no AWS. Están probados en la CI con PostgreSQL real (`infra/lightsail/test/prueba-base.sh`). Si el uso crece, cada servidor se sube al plan de 7 USD (1 GB), con la autorización correspondiente para superar el tope.
