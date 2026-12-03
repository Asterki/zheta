# Zheta

Monorepo for the Zheta backend, frontend, and shared API contracts.

## Local development

```bash
cp backend/.env.example backend/.env
npm install
npm run dev:backend
npm run dev:frontend
```

- Backend: http://localhost:3000/api/health
- Frontend: http://localhost:5173
- Shared: Zod schemas and API types in `shared/`

## Docker stack

The stack includes the backend, frontend, LiteLLM, and Piston.

```bash
cp .env.example .env
npm run docker:build
npm run docker:up
```

| Service | URL | Purpose |
| --- | --- | --- |
| frontend | http://localhost:8080 | Nginx serving the built SPA |
| backend | http://localhost:3000 | Express API |
| litellm | http://localhost:4000 | OpenAI-compatible model gateway |
| piston | http://localhost:2000 | Code execution API |

The frontend proxies `/api/*` to the backend, so both can be reached through
http://localhost:8080.

Useful commands:

```bash
npm run docker:logs
npm run docker:down
docker compose ps
```

### Exporting the images

`npm run docker:export` saves the backend and frontend images to
`dist/images/zheta-images.tar.gz`:

```bash
npm run docker:export
docker load -i dist/images/zheta-images.tar.gz
```

The exported images are tagged `zheta-backend:latest` and
`zheta-frontend:latest`.

### LiteLLM

Edit `litellm/config.yaml` to add, remove, or group models under `model_list`.
API keys and the master key are read from the root `.env` file:

```bash
OPENAI_API_KEY=...
ANTHROPIC_API_KEY=...
GEMINI_API_KEY=...
DEEPSEEK_API_KEY=...
LITELLM_MASTER_KEY=sk-zheta-local
```

After editing either file, restart the gateway:

```bash
docker compose restart litellm
```

Clients use the OpenAI-compatible endpoint at `http://localhost:4000/v1` with
the configured model name:

```bash
curl http://localhost:4000/v1/chat/completions \
  -H "Authorization: Bearer $LITELLM_MASTER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'
```

### Piston

Piston starts with the stack, but its runtimes live in a volume and must be
installed once. The `piston-bootstrap` service does this automatically for
`python`, `node`, and `typescript`:

```bash
docker compose logs -f piston-bootstrap
```

To install different or additional packages, set the list in the root `.env`
and recreate the service:

```bash
PISTON_PACKAGES="python node typescript gcc java"
docker compose up -d piston-bootstrap
```

Check the installed runtimes with:

```bash
curl http://localhost:2000/api/v2/runtimes
```

### Python runner

The backend exposes `POST /api/python-runs` to execute real CPython functions in
an isolated child process, one process per test case. It reports passed, failed,
exception, and timeout results separately. See [docs/pythonRunner.md](docs/pythonRunner.md).

```bash
curl http://localhost:3000/api/python-runs \
  -H "Content-Type: application/json" \
  -d '{"code":"def add(a, b):\n    return a + b\n","functionName":"add","tests":[{"args":[2,3],"expectedOutput":5}]}'
```

Use `PYTHON_RUNNER_MODE=mock` to iterate without CPython. The runner is not a
security boundary; review the hardening checklist before exposing it publicly.

### Python block instrumentation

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

### Python line/block profiling and traced memory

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

### Experimental Python growth benchmarks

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

### Análisis matemático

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
