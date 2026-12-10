# App de gestión Octupus

Aplicación web para la operación diaria y el control de gestión de Octupus (Pizquiz Solution S.A. en Argentina, Octupus Cloud SA de CV en México y, más adelante, Colombia). Reemplaza a APPLYSYS y al tablero de facturación. No reemplaza la contabilidad legal: es la visión de gestión que después se cruza con el estudio contable.

## Qué hay hoy

| Parte | Estado |
| --- | --- |
| Ingreso con clave y 2FA obligatorio, códigos de recuperación, bloqueo por intentos | Listo |
| Usuarios, roles con permisos por módulo y por sociedad | Listo |
| Auditoría de cada cambio con reversión | Listo |
| Sociedades, accionistas y participación en cascada | Listo |
| Monedas y tipo de cambio histórico con gráfico | Listo |
| Navegación por módulos según permisos | Listo |
| Ventas, órdenes de compra, caja, compras, comercial, proyectos, RRHH, tablero | Próximas etapas (ver `docs/plan.md`) |

## Levantarla en 10 minutos

Requisitos: Node 22, pnpm 10 y PostgreSQL 16 (o Docker).

```bash
pnpm install
cp .env.example apps/api/.env          # completar SESSION_SECRET y MFA_ENCRYPTION_KEY (ver abajo)
createdb octupus_dev && createdb octupus_test
pnpm --filter @octupus/dominio build
pnpm --filter @octupus/api build
pnpm db:migrate
SEED_ADMIN_EMAIL=vos@octupuscloud.com pnpm db:seed   # muestra la clave temporal del administrador
pnpm dev:api        # http://localhost:3000/api  (documentación: /api/docs)
pnpm dev:web        # http://localhost:5173
```

Generar las claves del `.env`:

```bash
openssl rand -hex 32       # SESSION_SECRET
openssl rand -base64 32    # MFA_ENCRYPTION_KEY
```

Con Docker: `docker compose up` levanta la base y la app en http://localhost:3000.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm test` | Todos los tests: dominio, API contra PostgreSQL real, web e infraestructura |
| `pnpm typecheck` | Chequeo de tipos de todo el repo |
| `pnpm build` | Compila todo |
| `pnpm --filter @octupus/api db:generate` | Genera la migración después de cambiar `apps/api/src/db/esquema.ts` |
| `sudo -u postgres bash infra/lightsail/test/prueba-base.sh` | Prueba réplica, respaldos, restauración y promoción con PostgreSQL real |

## Estructura

```
apps/api/          Backend NestJS. Un módulo por carpeta en src/modulos/
apps/web/          Frontend React. Mismas carpetas de módulos en src/paginas/
packages/dominio/  Cálculos de negocio puros con tests (costo hora, tipo de cambio, cascada)
infra/             Lightsail: dos servidores (principal y respaldo), réplica en vivo, respaldos, vigía; scripts probados en la CI
docs/              Decisiones (adr/), reglas de negocio, manual de usuario y runbooks
```

## Cómo se trabaja

- `main` está protegida. Cada cambio va en una rama `tipo/modulo-descripcion` y entra por pull request con la CI en verde.
- Commits en castellano con Conventional Commits: `feat(ventas): importa notas de crédito FCE`.
- Cada PR trae sus tests. Las fórmulas de negocio van en `packages/dominio` con casos reales de las planillas.
- Cada cambio de base es una migración versionada. Nunca se edita producción a mano.
- Secretos fuera del repo: `.env` local, Parameter Store y Secrets Manager en AWS.
- Una regla de negocio dudosa se pregunta antes de programarla, y la respuesta queda en `docs/reglas-de-negocio.md`.

Más detalle en `docs/`.
