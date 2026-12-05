# syntax=docker/dockerfile:1.7

# Single application image: the Express server serves the built SPA, the REST
# API, and the MCP endpoint from one port.

FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY shared/package.json shared/package.json

RUN npm ci

COPY shared shared
COPY backend backend
COPY frontend frontend

ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN npm run build --workspace @zheta/backend
RUN npm run build --workspace zheta-frontend

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV FRONTEND_DIR=/app/public
WORKDIR /app

# CPython is required by the Python runner service. SymPy is required by the
# symbolic math analyzer. In production, move both to a dedicated container
# with its own resource and network limits.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-sympy \
  && rm -rf /var/lib/apt/lists/*

# The backend bundle inlines @zheta/shared, so only its own dependencies are
# needed at runtime.
COPY backend/package.json ./package.json
RUN npm pkg delete dependencies."@zheta/shared" \
  && npm install --omit=dev --no-package-lock --no-audit --no-fund

COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/frontend/dist ./public
COPY backend/python ./python

# Benchmark experiments persist append-only JSON documents under this path.
RUN mkdir -p /app/data/benchmarks && chown -R node:node /app/data /app/public

USER node
EXPOSE 3000

CMD ["node", "dist/index.js"]
