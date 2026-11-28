# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
# argon2 includes N-API Linux x64/arm64 glibc prebuilds in the locked package.
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY tsconfig*.json ./
COPY src ./src
RUN pnpm run build

FROM deps AS prod-deps
RUN pnpm prune --prod

FROM base AS runtime
ENV NODE_ENV=production TZ=Asia/Shanghai PORT=3020
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3020
CMD ["node", "dist/index.js"]
