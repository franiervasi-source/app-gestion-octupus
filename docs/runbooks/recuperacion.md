# Si cae la región principal

Objetivo: volver a operar en unos 45 minutos, con una pérdida máxima de 5 minutos de datos.

La región de respaldo (Ohio, us-east-2) está en frío: ahí solo hay copias. AWS copia en forma continua los respaldos de la base (con restauración al segundo), los archivos de S3 y las imágenes de la app. El servidor y la base se crean recién cuando hacen falta, así que no cuestan nada mientras tanto.

## Pasos

1. **Confirmar la caída.** Llega el email "Octupus: la app no responde" y `https://gestion.octupuscloud.com/api/salud` no contesta. Revisar el AWS Health Dashboard para ver si es una caída de la región.
2. **Copiar los secretos a Ohio**, si no se hizo al instalar (ver despliegue.md, paso 3).
3. **Crear la base y el servidor en Ohio** con los valores que dejó el despliegue de producción (outputs `ArnRespaldosCopiados` y `ArnSecretoBase`):
   ```bash
   cd infra
   npx cdk deploy Octupus-Recuperacion -c arnRespaldos=<ArnRespaldosCopiados> -c arnSecretoDb=<ArnSecretoBase con región us-east-2>
   ```
   La base se restaura al último segundo disponible (unos 20 a 30 minutos). El servidor baja la app y arranca solo.
4. **Apuntar el DNS** a la IP nueva (output `IpServidor` de Octupus-Recuperacion):
   ```bash
   npx cdk deploy Octupus-Global -c ipProduccion=<IP nueva>
   ```
5. **Verificar**: ingresar, revisar el último movimiento cargado y avisar al equipo que lo cargado en los 5 minutos previos a la caída puede faltar.
6. **Volver a la normalidad** cuando la región principal esté de nuevo en pie: planificar la vuelta fuera del horario de trabajo (respaldo de la base de Ohio, restauración en N. Virginia y DNS).

Este procedimiento se prueba una vez por trimestre, y acá se anota cuánto tardó cada paso.

| Fecha del simulacro | Tiempo total | Observaciones |
| --- | --- | --- |
| | | |
