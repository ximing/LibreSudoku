# Build from the repository root: docker build -f server/Dockerfile .
FROM node:22-bookworm-slim AS base
RUN corepack enable
WORKDIR /app

FROM base AS tooling
RUN corepack prepare pnpm@10.30.3 --activate

FROM tooling AS deps
# argon2 includes N-API Linux x64/arm64 glibc prebuilds in the locked package.
COPY server/package.json server/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY server/tsconfig*.json ./
COPY server/src ./src
RUN pnpm run build

FROM tooling AS web-build
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm run build

FROM deps AS prod-deps
RUN pnpm prune --prod

FROM base AS runtime
ENV NODE_ENV=production TZ=Asia/Shanghai PORT=3020
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=web-build --chown=node:node /app/dist ./public
COPY --chown=node:node server/package.json ./
COPY --chown=node:node server/migrations ./migrations
USER node
EXPOSE 3020
CMD ["node", "dist/index.js"]
