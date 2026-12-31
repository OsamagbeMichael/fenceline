# The website, plus the scripts that fill and reset the database. Built from the project folder.
FROM node:24-bookworm-slim AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
# The build only needs an address to exist. It never connects.
RUN DATABASE_URL=postgres://build/none npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/web
COPY --from=build --chown=node:node /app/web ./
COPY db /app/db
USER node
CMD ["node_modules/.bin/next", "start", "--port", "3040"]
