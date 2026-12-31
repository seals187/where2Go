# syntax=docker/dockerfile:1

# --- Abhängigkeiten ---
FROM node:24.24.0-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit

# --- Tests: docker build --target test ./web ---
FROM deps AS test
COPY . .
RUN npx tsc --noEmit && npm test

# --- Website bauen ---
FROM deps AS build
COPY . .
# 1 = gespeicherte Beispielantworten statt Valhalla (nur zum Testen des Frontends)
ARG W2G_MOCK=0
RUN VITE_MOCK=$W2G_MOCK npx vite build

# --- Betrieb: nur Caddy, kein Node.js ---
FROM caddy:2.11.9-alpine
RUN addgroup -S w2g && adduser -S -G w2g -H w2g \
    && mkdir -p /data /config && chown -R w2g:w2g /data /config
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
USER w2g
EXPOSE 8080
