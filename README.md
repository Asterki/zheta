# Zheta

Monorepo for the Zheta backend, frontend, and shared API contracts. The
production image packages the SPA, REST API, and MCP endpoint behind one port.

- [Development guide](docs/development.md) - local setup and development servers
- [Deployment guide](docs/deployment.md) - GHCR image, server setup, and `zheta.asterki.xyz`
- [Testing guide](docs/testing.md) - current suite and planned coverage
- [Python runner](docs/pythonRunner.md)
- [Python instrumentation](docs/pythonInstrumentation.md)
- [Python profiling](docs/pythonProfiling.md)
- [Python benchmarks](docs/pythonBenchmark.md)
- [Math analysis spec](docs/math-analysis-spec.md) and
  [theory](docs/math-analysis-theory.md)

## Local development

```bash
cp backend/.env.example backend/.env
npm install
npm run dev:backend
```

In a second terminal:

```bash
npm run dev:frontend
```

- Backend: http://localhost:3000/api/health
- Frontend: http://localhost:5173
- MCP: http://localhost:3000/mcp
- Shared: Zod schemas and API types in `shared/`

The backend can also serve the built SPA on its own port:

```bash
npm run build
FRONTEND_DIR=frontend/dist npm run dev:backend
# http://localhost:3000
```

See [docs/development.md](docs/development.md) for environment variables, CORS,
SymPy, LiteLLM, Piston, and troubleshooting.

## Docker stack

The `app` image contains the built frontend, Express API, Python runner, and MCP
endpoint. LiteLLM and Piston remain sidecar services because they need their own
processes and volumes.

### Pull the published image

CI publishes the application image to GitHub Container Registry:

```bash
docker pull ghcr.io/asterki/zheta:latest
```

For production deployment, server setup, DNS, and the optional automatic deploy
workflow, see [docs/deployment.md](docs/deployment.md).

### Build locally

```bash
cp .env.example .env
npm run docker:build
npm run docker:up
```

| Service | URL | Purpose |
| --- | --- | --- |
| app | http://localhost:8080 | SPA + REST API + MCP on one port |
| litellm | http://localhost:4000 | OpenAI-compatible model gateway |
| piston | http://localhost:2000 | Code execution API |

Useful commands:

```bash
npm run docker:logs
npm run docker:down
docker compose ps
```

The app serves `/api/*` and `/mcp` directly and falls back to `index.html` for
other GET requests, so the SPA uses same-origin requests by default.

### Exporting the image

`npm run docker:export` saves the application image to
`dist/images/zheta-app.tar.gz`:

```bash
npm run docker:export
docker load -i dist/images/zheta-app.tar.gz
```

The exported image is tagged `zheta-app:latest`.

## MCP endpoint

`POST /mcp` is a stateless MCP server over Streamable HTTP. It exposes the same
capabilities as the REST API:

- `run_python_tests`
- `instrument_python`
- `profile_python`
- `run_python_benchmark`
- `export_python_benchmark`
- `analyze_math`
- `fit_math_curves`
- `validate_math_suite`
- `get_math_demo`

Smoke test:

```bash
curl -sS http://localhost:3000/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'
```

Use `POST` for all MCP traffic. The endpoint is stateless, so `GET`/`DELETE`
return `405`.

## LiteLLM

`litellm/config.yaml` is the editable model registry. API keys are read from the
root `.env`, which is ignored by Git:

```bash
OPENAI_API_KEY=...
ANTHROPIC_API_KEY=...
GEMINI_API_KEY=...
DEEPSEEK_API_KEY=...
OPENCODE_API_KEY=...
LITELLM_MASTER_KEY=sk-zheta-local
```

The OpenCode Go gateway is configured as an OpenAI-compatible provider and
exposes DeepSeek V4.1 Flash as `deepseek-v4.1-flash`:

```yaml
- model_name: deepseek-v4.1-flash
  litellm_params:
    model: openai/deepseek-v4.1-flash
    api_base: https://opencode.ai/inference/go/openai/v1
    api_key: os.environ/OPENCODE_API_KEY
```

After editing the config or `.env`, restart the gateway:

```bash
docker compose restart litellm
```

Clients use the OpenAI-compatible endpoint at `http://localhost:4000/v1`:

```bash
curl http://localhost:4000/v1/chat/completions \
  -H "Authorization: Bearer $LITELLM_MASTER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek-v4.1-flash","messages":[{"role":"user","content":"Hello"}]}'
```

## Piston

Piston starts with the stack, but its runtimes live in a volume and must be
installed once. The `piston-bootstrap` service does this automatically for
`python`, `node`, and `typescript`:

```bash
docker compose logs -f piston-bootstrap
```

To install different or additional packages, set the list in the root `.env` and
recreate the service:

```bash
PISTON_PACKAGES="python node typescript gcc java"
docker compose up -d piston-bootstrap
```

Check the installed runtimes:

```bash
curl http://localhost:2000/api/v2/runtimes
```

## Python runner

`POST /api/python-runs` executes real CPython functions in an isolated child
process, one process per test case. It reports passed, failed, exception, and
timeout results separately. See [docs/pythonRunner.md](docs/pythonRunner.md).

```bash
curl http://localhost:3000/api/python-runs \
  -H "Content-Type: application/json" \
  -d '{"code":"def add(a, b):\n    return a + b\n","functionName":"add","tests":[{"args":[2,3],"expectedOutput":5}]}'
```

Use `PYTHON_RUNNER_MODE=mock` to iterate without CPython. The runner is not a
security boundary; review the hardening checklist before exposing it publicly.

## Python block instrumentation

`POST /api/python-instrumentations` executes an instrumented temporary copy of
the submitted code and reports direct and inclusive line-event/block-iteration
counts mapped to the original source. See
[docs/pythonInstrumentation.md](docs/pythonInstrumentation.md).

```bash
curl http://localhost:3000/api/python-instrumentations \
  -H "Content-Type: application/json" \
  -d '{"code":"def triangular(n):\n    total = 0\n    for i in range(n):\n        for j in range(i):\n            total += 1\n    return total\n","functionName":"triangular","tests":[{"args":[5],"expectedOutput":10}]}'
```

Instrumented timings include instrumentation overhead and must not be used as
benchmark baselines; use `/api/python-runs` for performance measurements.

## Python line/block profiling and traced memory

`POST /api/python-profilings` runs the function in three separate child-process
phases: an uninstrumented baseline, a `sys.settrace` line profile with block
aggregation, and a `tracemalloc` peak-memory trace. Line and block times are
exclusive (`selfTimeNs`, nanoseconds); block inclusive values must not be summed.
Traced memory is Python's `tracemalloc` peak, not process/container/host RSS. See
[docs/pythonProfiling.md](docs/pythonProfiling.md).

```bash
curl http://localhost:3000/api/python-profilings \
  -H "Content-Type: application/json" \
  -d '{"code":"def triangular(n):\n    total = 0\n    for i in range(n):\n        for j in range(i):\n            total += 1\n    return total\n","functionName":"triangular","tests":[{"args":[5],"expectedOutput":10}]}'
```

## Experimental Python growth benchmarks

`POST /api/python-benchmarks` runs an uninstrumented function over increasing
input sizes with repeated samples, deterministic generators, and explicit
distinct/repeated input families. Input generation and copies happen outside the
timed region, and earlier samples survive when a larger size is interrupted. The
store is append-only and is exported for `M03` with
`GET /api/python-benchmarks/:experimentId/export`. Benchmark runs acquire an
exclusive inference gate so AI requests cannot overlap a measurement. See
[docs/pythonBenchmark.md](docs/pythonBenchmark.md).

```bash
curl http://localhost:3000/api/python-benchmarks \
  -H "Content-Type: application/json" \
  -d '{"experimentId":"growth-sum","problemId":"sum-list","code":"def total(values):\n    return sum(values)\n","functionName":"total","generator":{"kind":"random-integers"},"seed":7,"sizes":[1000,2000,4000],"families":[{"id":"distinct","kind":"distinct"},{"id":"repeated","kind":"repeated"}],"repetitions":5,"warmupRepetitions":1}'
```

## Análisis matemático

The backend exposes `/api/math-analysis` to derive abstract work from the Python
AST, fit empirical curves, validate M02 against E02 counts, and produce a demo
that keeps the three evidence pillars separate.

- `POST /api/math-analysis/analyze`
- `POST /api/math-analysis/fit-curves`
- `POST /api/math-analysis/validate-suite`
- `GET /api/math-analysis/demo`

The symbolic analyzer needs CPython 3.9+ and SymPy. The Docker image installs
`python3-sympy`; for a local interpreter run `python -m pip install sympy`. See
[math-analysis-spec.md](docs/math-analysis-spec.md) and
[math-analysis-theory.md](docs/math-analysis-theory.md).

```bash
curl http://localhost:3000/api/math-analysis/analyze \
  -H "Content-Type: application/json" \
  -d '{"code":"def triangular(n):\n    for i in range(n - 1):\n        for j in range(i + 1, n):\n            x = 1\n","functionName":"triangular"}'
```

```bash
curl http://localhost:3000/api/math-analysis/demo
```

## Tests

```bash
npm test
npm run test:coverage
npm run typecheck
npm run build
```

The backend uses the Node.js test runner with colocated `*.test.ts` files. The
current suite covers shared contracts, HTTP envelopes, MCP initialization and
tool calls, Python execution, instrumentation, profiling, benchmarks, and math
analysis. See
[docs/testing.md](docs/testing.md) for conventions and the planned end-to-end,
frontend, MCP, and container suites.
