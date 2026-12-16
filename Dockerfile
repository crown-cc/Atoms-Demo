FROM node:22.14.0-bookworm-slim AS base
WORKDIR /app
RUN npm install --global pnpm@10.15.0
COPY . .
RUN pnpm install --frozen-lockfile
FROM base AS api
RUN pnpm --filter @atoms/backend build
WORKDIR /app/apps/backend
ENV NODE_ENV=production
CMD ["node","dist/main.js"]
FROM base AS build
RUN pnpm --filter @atoms/web build
FROM node:22.14.0-bookworm-slim AS web
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
ENV NODE_ENV=production PORT=4000 HOSTNAME=0.0.0.0
CMD ["node","apps/web/server.js"]
