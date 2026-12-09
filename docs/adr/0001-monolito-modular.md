# 0001. Monolito modular en TypeScript

Fecha: 2026-12-09 · Estado: aceptada

## Contexto
Decenas de usuarios, miles de movimientos por año, costo de nube del orden de decenas de dólares y una app que tiene que poder seguir cualquier desarrollador.

## Decisión
Un solo servicio (NestJS) con una sola base PostgreSQL, separado en módulos por dominio (`plataforma`, `ventas`, `contratos`, `caja`, …). Frontend React servido por el mismo servidor en producción. TypeScript en todo el repo, incluida la infraestructura (CDK).

Un módulo usa a otro solo a través de su servicio exportado, nunca leyendo sus tablas directo.

## Consecuencias
Un despliegue, una base, transacciones simples entre módulos. Si algún módulo creciera mucho, se puede separar más adelante porque los límites ya están marcados.
