# The memcard web app for a server of our own (deploy/docker-compose.yml; guide:
# docs/deploy-server.md). One image holds the built site and the workspace tools the
# start script needs: migrations and the seed catalogue run with tsx before the site starts.
FROM node:22-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# Dependencies first, so a code-only change reuses this layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/catalogue/package.json packages/catalogue/
COPY packages/config/package.json packages/config/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/integrations/package.json packages/integrations/
RUN pnpm install --frozen-lockfile

COPY . .
# Nothing in the build talks to the database, but the code expects an address to exist.
RUN DATABASE_URL=postgres://build:build@127.0.0.1:1/build pnpm --filter @memcard/web build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "deploy/start-web.sh"]
