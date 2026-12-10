# Imagen única: la API sirve también el frontend compilado.
FROM --platform=linux/amd64 node:22-bookworm-slim AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/dominio/package.json packages/dominio/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @octupus/dominio build && pnpm --filter @octupus/api build && pnpm --filter @octupus/web build
RUN pnpm deploy --filter @octupus/api --prod --legacy /out/api && cp -r apps/api/dist /out/api/dist && cp -r apps/web/dist /out/web

FROM --platform=linux/amd64 node:22-bookworm-slim
ARG APP_VERSION=desarrollo
ENV NODE_ENV=production PORT=3000 WEB_DIST=/app/web APP_VERSION=$APP_VERSION
WORKDIR /app
COPY --from=build /out/api ./api
COPY --from=build /out/web ./web
# Scripts de los servidores (réplica, respaldos, vigía): viajan versionados con la app
COPY infra/lightsail/servidor ./servidor
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:3000/api/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Aplica migraciones pendientes y arranca
CMD ["sh", "-c", "node api/dist/db/migrar.js && node api/dist/db/semilla.js && node api/dist/main.js"]
