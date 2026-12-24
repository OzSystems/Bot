# syntax=docker/dockerfile:1

# ---- production dependencies, from the lockfile ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ---- runtime ----
FROM node:22-alpine

ENV NODE_ENV=production \
    DATA_DIR=/data

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

# The status and heartbeat live outside /app, so a mounted volume never hides the code
RUN mkdir -p /data && chown node:node /data

USER node

HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 \
  CMD ["node", "src/healthcheck.js"]

# /restart exits the process; restart: unless-stopped in docker-compose.yml starts it again
CMD ["node", "src/index.js"]
