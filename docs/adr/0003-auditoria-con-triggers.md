# 0003. Auditoría con triggers de PostgreSQL

Fecha: 2026-12-09 · Estado: aceptada

## Decisión
Cada tabla de negocio tiene dos triggers:
- `poner_trazabilidad()` completa `creado_por`, `modificado_por` y `modificado_el`.
- `auditar()` guarda en `auditoria` el antes y el después de la fila, el usuario, la IP y la fecha.

El backend indica el usuario con `set_config('app.usuario_id', …, true)` dentro de cada transacción (`DbService.transaccion`). La tabla `auditoria` no admite UPDATE ni DELETE. `revertir_cambio(id, forzar)` deja un registro como estaba generando un cambio nuevo, también auditado. Si el registro cambió después, no revierte salvo que se fuerce.

En `usuarios` no se guardan la clave, el secreto 2FA ni los contadores de ingreso.

## Para sumar una tabla nueva
1. Agregarla en `esquema.ts` con los campos de `trazabilidad`.
2. En una migración, crear sus triggers (ver `0001_auditoria.sql`) y sumarla a la lista de `revertir_cambio`.
3. Agregar su nombre legible en `NOMBRES_TABLAS` (auditoria.controller.ts).
