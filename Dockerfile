# Stage 1: Build client & server
FROM node:24-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Minimal production runtime (Debian glibc + libgomp1 for onnxruntime-node & sharp)
FROM node:24-slim AS runner

RUN apt-get update \
  && apt-get install -y --no-install-recommends libgomp1 ca-certificates unzip libarchive-tools fontconfig fonts-dejavu-core \
  && (apt-get install -y --no-install-recommends 7zip || apt-get install -y --no-install-recommends p7zip-full) \
  && fc-cache -f \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV DATA_DIR=/app/data
ENV UV_THREADPOOL_SIZE=16
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

RUN mkdir -p /app/data/uploads/originals /app/data/uploads/medium /app/data/uploads/thumbs /app/data/uploads/crops /app/data/models/custom

EXPOSE 3001

CMD ["node", "dist/server/server/index.js"]
