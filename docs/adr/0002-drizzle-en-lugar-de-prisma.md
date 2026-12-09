# 0002. Drizzle ORM con migraciones en SQL

Fecha: 2026-12-09 · Estado: aceptada (reemplaza a Prisma, propuesto en el plan)

## Contexto
El plan proponía Prisma. Prisma necesita descargar un binario propio para correr migraciones, y eso falla en entornos con red restringida. Además, la auditoría se implementa con triggers y funciones de PostgreSQL, que en Prisma quedan fuera del esquema.

## Decisión
Drizzle ORM: es solo TypeScript, tipa las consultas desde `apps/api/src/db/esquema.ts` y genera migraciones SQL legibles en `apps/api/src/db/migraciones/`. Las migraciones escritas a mano (triggers, funciones) conviven con las generadas.

## Consecuencias
Las migraciones se revisan como SQL en cada PR. La CI falla si el esquema cambió y falta la migración.
