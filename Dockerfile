
FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package*.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi \
    && npm ci

COPY . .
RUN npm run build

FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    ADTIS_PRIVATE_STORAGE=/app/.local/private-objects
WORKDIR /app

COPY --chown=node:node package*.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi \
    && npm ci --omit=dev

COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/shared ./shared
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/scripts ./scripts

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates clamav python3 \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -m 0700 -o node -g node /app/.local/private-objects
USER node

# Verifica o executor Python real na camada operacional, sem rede nem banco.
RUN --network=none --mount=type=bind,from=build,source=/app/tests,target=/app/tests,ro \
    node --test tests/disec-portfolio-impact.test.mjs

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/readiness',{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1})"

CMD ["node", "server/start.mjs"]
