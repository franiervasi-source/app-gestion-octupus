# Si cae la región primaria

Objetivo: volver a operar en unos 15 minutos con una pérdida máxima de 5 minutos de datos.

1. **Confirmar la caída**: Route 53 → chequeo `ChequeoPrimaria` en rojo, o `https://gestion.octupuscloud.com/api/salud` sin respuesta. El DNS ya apunta a la secundaria después de unos 90 segundos.
2. **Promover la réplica** (us-east-2):
   ```bash
   aws rds promote-read-replica --region us-east-2 --db-instance-identifier octupus-produccion-replica
   aws rds wait db-instance-available --region us-east-2 --db-instance-identifier octupus-produccion-replica
   ```
3. **Arrancar la app en la secundaria** (Session Manager al servidor de us-east-2):
   ```bash
   sudo /opt/octupus/actualizar.sh
   ```
4. **Verificar**: ingresar a la app, revisar el último movimiento cargado y avisar al equipo que todo lo cargado en los últimos 5 minutos antes de la caída puede tener que cargarse de nuevo.
5. **Volver a la normalidad** (con la primaria de nuevo en pie): crear una réplica nueva desde la base promovida, invertir los roles en `infra/bin/octupus.ts` y desplegar. Planificarlo fuera del horario de trabajo.

Este procedimiento se prueba una vez por trimestre en un horario acordado, y se anota acá cuánto tardó cada paso.

| Fecha del simulacro | Tiempo total | Observaciones |
| --- | --- | --- |
| | | |
