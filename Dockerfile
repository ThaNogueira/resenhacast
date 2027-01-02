# ---------- 1) build do frontend (React + Vite) ----------
FROM node:22-alpine AS client
WORKDIR /build/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
# o vite.config aponta o build para ../server/public
RUN npm run build

# ---------- 2) build do servidor (TypeScript) ----------
FROM node:22-alpine AS server
WORKDIR /build/server
COPY server/package*.json ./
RUN npm ci
COPY server/src ./src
COPY server/tsconfig.json ./
RUN npm run build

# ---------- 3) imagem final, só produção ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache ffmpeg
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=server /build/server/dist ./dist
COPY server/assets ./assets
COPY --from=client /build/server/public ./public

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT:-3000}/health \
   || wget -qO- --no-check-certificate https://127.0.0.1:${PORT:-3000}/health \
   || exit 1

CMD ["node", "dist/index.js"]
