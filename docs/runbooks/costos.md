# Costo mensual en AWS

**Tope: 10 USD por mes.** Lo fijó Juan Ignacio el 09/12/2026. Superarlo o modificar el presupuesto requiere su autorización explícita. En la cuenta hay un presupuesto `octupus-tope-10-usd` que avisa por email a juanignacio@octupus.com al 80 % y al 100 % (real y proyectado). Si el gasto real llega al 100 %, AWS frena solo el rol de despliegue para que no pueda crear recursos nuevos (`infra/scripts/configurar-cuenta.sh`). El presupuesto mide el gasto sin descontar los créditos, para ver el costo real.

> La tabla de abajo corresponde al diseño anterior (~36 USD). Se reemplaza por el diseño en Lightsail de ~10 USD (en curso).

Precios aproximados de lista en N. Virginia, a confirmar con la calculadora de AWS (calculator.aws). No incluyen impuestos.

| Componente | USD por mes |
| --- | --- |
| Servidor de producción (EC2 t4g.micro + disco de 20 GB) | 7,7 |
| IP pública fija (AWS cobra cada IPv4) | 3,6 |
| PostgreSQL administrado (RDS db.t4g.micro + 20 GB gp3) | 14 |
| Copia continua de los respaldos de la base en Ohio | 2,5 |
| Archivos en S3 y su copia en Ohio | 1 |
| DNS, chequeo de salud y aviso de caída | 1,5 |
| Secreto de la base (Secrets Manager, con su copia) | 0,8 |
| **Producción** | **≈ 31** |
| Desarrollo (t4g.nano con PostgreSQL adentro, prendido días hábiles de 8 a 21) | ≈ 3 |
| Asistente IA (uso bajo, opcional) | ≈ 2 |
| **Total** | **≈ 36** |

Antes de este ajuste el estimado era de unos 75 USD por mes.

## Qué se resignó para bajar el costo

| Antes | Ahora | Efecto |
| --- | --- | --- |
| Réplica de la base corriendo en Ohio | Copia continua de los respaldos en Ohio | La pérdida máxima de datos sigue en 5 minutos. Recuperar lleva unos 45 minutos en lugar de 15. |
| Servidor en espera en Ohio | Se crea al recuperar, desde el código | Mismo efecto: más tiempo de recuperación, cero costo mientras tanto. |
| Servidor t4g.small (2 GB) | t4g.micro (1 GB) | Alcanza para decenas de usuarios. Si se queda corto, se sube con una línea en `infra/lib/region-stack.ts`. |
| Desarrollo con base administrada | PostgreSQL en el mismo servidor, apagado de noche | Desarrollo no tiene respaldo: es para probar. |
| Cuentas separadas para desarrollo y producción | Una sola cuenta, separada por stacks y etiquetas | Unir la cuenta a una AWS Organization hace perder los créditos gratuitos. |

## Para bajar todavía más (no recomendado por ahora)

PostgreSQL dentro del servidor de producción, con respaldo continuo a S3 cada 5 minutos (pgBackRest o WAL-G), deja el total en unos 18 USD por mes. A cambio, las actualizaciones de la base, los respaldos y la restauración pasan a depender del equipo y no de AWS.

## Créditos

Una cuenta nueva de AWS recibe hasta 200 USD en créditos (100 al abrirla y hasta 100 más por usar servicios), que vencen a los 6 meses. Para una startup de menos de 10 años, autofinanciada y con sitio web, AWS Activate Founders da 1.000 USD. Ver el detalle en el chat de la propuesta.
