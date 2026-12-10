# 0005. Dos servidores Lightsail con PostgreSQL propio y réplica en vivo

Fecha: 10/12/2026 · Estado: aceptada (reemplaza el diseño con EC2 y RDS)

## Contexto
Tope de 10 USD por mes, sin resignar: dos regiones, base replicada, respaldo continuo, recuperación automática y entornos separados.

## Decisión
- Dos servidores Lightsail de 5 USD: principal en us-east-1 y respaldo en us-east-2.
- PostgreSQL 16 en Docker. El respaldo mantiene una réplica en vivo (streaming por TLS), recibe el registro de cambios con `pg_receivewal` y hace una copia completa diaria (7 días de retención).
- Un vigía en el respaldo promueve la réplica y cambia el DNS si el principal no responde 3 minutos. Un cerco en el principal se apaga si el DNS ya no le apunta.
- El entorno de desarrollo vive en el servidor de respaldo.
- Los servidores se registran en Systems Manager (nivel estándar, sin costo): GitHub publica por SSM y los servidores leen secretos de Parameter Store, sin SSH ni claves.
- Los scripts de servidor viajan dentro de la imagen de la app.

## Consecuencias
Costo fijo de 10 USD. Las actualizaciones de PostgreSQL y los respaldos dependen de nuestros scripts, probados en la CI con PostgreSQL real.
