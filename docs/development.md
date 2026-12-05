# Development guide

This is the primary setup guide for running Zheta locally. The Docker stack is
documented in the [README](../README.md); use this guide while changing code.

## Prerequisites

- Node.js 24 and npm 11+ (the repository is an npm workspace).
- CPython 3.9+ on `PATH` as `python3` for the Python runner, profiler,
  instrumentation runner, and symbolic analyzer.
- SymPy for `/api/math-analysis` (`python3 -m pip install sympy`).
- Docker only if you want to run LiteLLM or Piston locally.

## First-time setup

From the repository root:

```bash
cp backend/.env.example backend/.env
npm install
```

`npm install` installs the `backend`, `frontend`, and `shared` workspaces. Zod is
pinned to 4.6.7 in every package and in the root `overrides`; do not bump it in
one package only.

## Run the development servers

The frontend and backend are separate processes in development. Open two
terminals:

```bash
# Terminal 1 - Express API, MCP endpoint, and Python services
npm run dev:backend
```

```bash
# Terminal 2 - Vite dev server with HMR
npm run dev:frontend
```

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| REST API | http://localhost:3000/api |
| Health check | http://localhost:3000/api/health |
| MCP endpoint | http://localhost:3000/mcp |

The backend reloads through `tsx watch`. Vite reloads the frontend through HMR.

### Frontend and API origin

The frontend reads `VITE_API_BASE_URL` at build time. In development it defaults
to same-origin, which means requests go to the Vite server. To call the backend
directly, create `frontend/.env.local`:

```bash
VITE_API_BASE_URL=http://localhost:3000
```

The backend allows `CORS_ORIGIN` (default `http://localhost:5173` in
`backend/.env.example`). Add comma-separated origins when you use more than one.

### Serving the built SPA from Express

When `FRONTEND_DIR` contains an `index.html`, the backend also serves the built
SPA on the same port. This is how the production image works:

```bash
npm run build
FRONTEND_DIR=frontend/dist npm run dev:backend
# Open http://localhost:3000
```

`/api/*` and `/mcp` keep their dedicated handlers; every other GET falls back to
`index.html`.

## Environment variables

`backend/src/config/env.ts` validates the environment at startup and exits with a
readable error when a value is invalid.

Common backend variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated allowed origins |
| `FRONTEND_DIR` | `frontend/dist` | Built SPA directory |
| `PISTON_URL` | `http://localhost:2000` | Piston execution API |
| `LITELLM_URL` | `http://localhost:4000` | OpenAI-compatible model gateway |
| `LITELLM_MASTER_KEY` | `sk-zheta-local` | LiteLLM virtual key |
| `PYTHON_RUNNER_MODE` | `real` | Use `mock` to iterate without CPython |

The Python limits and benchmark settings are documented in
[pythonRunner.md](pythonRunner.md), [pythonInstrumentation.md](pythonInstrumentation.md),
[pythonProfiling.md](pythonProfiling.md), and [pythonBenchmark.md](pythonBenchmark.md).

## Optional local dependencies

### LiteLLM

The Docker stack runs LiteLLM from `litellm/config.yaml`:

```bash
cp .env.example .env
# Add provider keys and OPENCODE_API_KEY to .env
docker compose up -d litellm
```

The OpenCode Go entry is exposed as `deepseek-v4.1-flash` and reads
`OPENCODE_API_KEY` from the environment. Never commit `.env`; it is ignored by
Git.

Point the backend at the proxy:

```bash
LITELLM_URL=http://localhost:4000
LITELLM_MASTER_KEY=sk-zheta-local
```

### Piston

Piston is optional for the local Python runner because the backend can execute
CPython directly. The Docker stack still runs it for environment parity:

```bash
docker compose up -d piston piston-bootstrap
docker compose logs -f piston-bootstrap
```

### SymPy

The symbolic analyzer shells out to CPython with SymPy:

```bash
python3 -m pip install sympy
python3 backend/python/math_analyzer.py <<'JSON'
{"code":"def f(n):\n    return n\n","functionName":"f"}
JSON
```

Without SymPy, `/api/math-analysis` and the related validation tests are
unavailable or skipped.

## MCP endpoint

The backend exposes a stateless MCP server over Streamable HTTP at `/mcp`:

```bash
curl -sS http://localhost:3000/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'
```

Use `POST` for all MCP requests. `GET` and `DELETE` return `405` because the
endpoint keeps no per-client session state. The available tools mirror the REST
services: Python test runs, instrumentation, profiling, benchmarks, math
analysis, curve fitting, validation, and the three-pillar demo.

## Useful commands

```bash
npm run typecheck
npm run build
npm test
npm run test:coverage
npm run lint --workspace zheta-frontend
```

## Troubleshooting

- **`Invalid environment variables`** - compare `backend/.env` with
  `backend/.env.example`; the error lists the failing keys.
- **Python tests report `mode: "mock"`** - unset `PYTHON_RUNNER_MODE` or set it to
  `real`.
- **Math analysis is unavailable** - install SymPy in the interpreter selected by
  `PYTHON_RUNNER_PYTHON_BIN` (or `python3`).
- **Frontend cannot reach the API** - set `VITE_API_BASE_URL` and make sure the
  value is included in `CORS_ORIGIN`.
- **Port already in use** - change `PORT` for the backend or pass
  `--port` to Vite.
