FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
COPY apps/api/src/env.ts apps/api/src/
RUN pnpm install --frozen-lockfile --filter api...
COPY apps/api apps/api
RUN pnpm --filter api build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production LOG_FORMAT=json
COPY --from=build --chown=node:node /app ./__STORAGE_DOCKERFILE__
WORKDIR /app/apps/api
USER node
EXPOSE 3001
# Checks the variables, applies pending migrations, then starts. Suitable for a single instance.
# (A project generated before check-env.ts existed starts without the check.)
CMD ["sh", "-c", "{ [ ! -f dist/check-env.js ] || node dist/check-env; } && node_modules/.bin/prisma migrate deploy && exec node dist/main"]
