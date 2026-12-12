FROM scratch AS source
COPY . /

FROM oven/bun:1.3.12 AS bun
FROM node:24-bookworm-slim AS core
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl libreoffice-writer fonts-noto-cjk && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /srv/crm
COPY package.json bun.lock ./
COPY packages/auth/package.json packages/auth/
COPY packages/db/package.json packages/db/prisma.config.ts packages/db/
COPY packages/db/prisma/schema.prisma packages/db/prisma/
COPY packages/env packages/env
COPY packages/ui/package.json packages/ui/
COPY packages/typescript-config/package.json packages/typescript-config/
COPY apps/app/package.json apps/app/
COPY apps/api/package.json apps/api/
COPY apps/api/scripts/chmod-trpc-binary.mjs apps/api/scripts/
COPY apps/agent/package.json apps/agent/
COPY apps/agent/scripts/patch-eve-local-recovery.mjs apps/agent/scripts/
RUN BUN_CONFIG_MAX_HTTP_REQUESTS=8 DATABASE_URL=postgresql://build@localhost/build \
    timeout --signal=KILL 900s bun install --network-concurrency 8 --concurrent-scripts 1 --frozen-lockfile && bun pm cache rm
COPY . .
ARG CRM_ORIGIN
ARG CRM_TITLE
ENV NEXT_TELEMETRY_DISABLED=1
RUN node -e 'const fs=require("node:fs"),p="apps/app/public/site.webmanifest",m=JSON.parse(fs.readFileSync(p));m.name=process.env.CRM_TITLE;m.short_name=m.name;fs.writeFileSync(p,JSON.stringify(m))'
RUN cd apps/app && RAYON_NUM_THREADS=2 UV_THREADPOOL_SIZE=2 CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=2400 NODE_ENV=production APP_TITLE="$CRM_TITLE" API_URL="$CRM_ORIGIN" APP_URL="$CRM_ORIGIN" DATABASE_URL=postgresql://build@localhost/build BETTER_AUTH_SECRET="$(openssl rand -hex 32)" ALLOWED_SIGN_IN=build@example.invalid node node_modules/next/dist/bin/next build

FROM docker:29-cli AS dockercli
FROM core AS assistant
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
RUN cd apps/agent && DATABASE_URL=postgresql://build@localhost/build node node_modules/eve/bin/eve.js build
