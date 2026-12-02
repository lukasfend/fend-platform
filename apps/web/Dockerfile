# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f apps/web/Dockerfile .
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
# Optional build secret "ca": extra CA bundle for builds behind a TLS-inspecting proxy (not needed on Coolify).
RUN --mount=type=cache,id=pnpm,target=/pnpm/store --mount=type=secret,id=ca,required=false \
    NODE_EXTRA_CA_CERTS=$([ -f /run/secrets/ca ] && echo /run/secrets/ca) pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter web build
# Bundle the two CLI entry points so the runtime image needs no tsx or dev dependencies.
RUN pnpm exec esbuild packages/db/src/migrate.ts --bundle --platform=node --format=esm \
      --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);" \
      --outfile=/out/db/dist/migrate.mjs \
 && pnpm exec esbuild apps/web/scripts/admin-bootstrap.ts --bundle --platform=node --format=esm \
      --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);" \
      --outfile=/out/scripts/admin-bootstrap.mjs \
 && cp -r packages/db/migrations /out/db/migrations

FROM ${NODE_IMAGE} AS runner
# Shown in the admin cockpit; Coolify can pass the Git commit as build arg.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S -g 1001 fend && adduser -S -u 1001 -G fend fend
COPY --from=build --chown=fend:fend /repo/apps/web/.next/standalone ./
COPY --from=build --chown=fend:fend /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=fend:fend /repo/apps/web/public ./apps/web/public
COPY --from=build --chown=fend:fend /out/db ./db
COPY --from=build --chown=fend:fend /out/scripts ./scripts
USER fend
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# Apply pending migrations, then start the server. A failed migration stops the container.
CMD ["sh", "-c", "node db/dist/migrate.mjs && exec node apps/web/server.js"]
