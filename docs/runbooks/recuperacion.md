# Si cae el servidor principal

## Automático
El vigía del servidor de respaldo chequea `https://<dominio>/api/salud` del principal cada 30 segundos. Si falla 6 veces seguidas (3 minutos):
1. Promueve la réplica: la base del respaldo pasa a aceptar escrituras.
2. Levanta la app de producción en el respaldo.
3. Cambia el DNS del dominio a la IP del respaldo (si el dominio está en Lightsail; con la dirección provisoria hay que avisar a los usuarios la dirección del respaldo).
4. Manda un email a juanignacio@octupus.com.

Si el principal vuelve, su cerco ve que el dominio ya no le apunta y apaga su app y su base, para que nunca escriban los dos a la vez.

Datos: se pierde a lo sumo lo que no llegó a viajar al respaldo antes de la caída (en general, nada; como máximo los últimos segundos).

## Volver a tener dos servidores
Con el respaldo funcionando como principal, planificar fuera de horario:
1. Borrar el servidor caído y crear uno nuevo con el flujo Infraestructura, intercambiando los roles (el viejo respaldo pasa a ser el principal).
2. Publicar de nuevo: el servidor nuevo arma su réplica solo.

## Restaurar a un momento (error humano)
En el servidor de respaldo (Run command):
```bash
docker compose -f /opt/octupus/compose.yml exec -T receptor-wal bash /scripts/restaurar-a-momento.sh "2027-03-15 14:05:00+00" /respaldos/restaurada
```
Deja una base restaurada al segundo pedido en `/opt/octupus/respaldos/restaurada`, para levantarla aparte y recuperar los datos. La base en uso no se toca.

Este procedimiento se prueba una vez por trimestre.

| Fecha del simulacro | Tiempo total | Observaciones |
| --- | --- | --- |
| | | |
