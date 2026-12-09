# Testing guide

Zheta uses the built-in Node.js test runner with `tsx` for TypeScript. Tests are
colocated with the code they cover and use `node:assert/strict`; there is no
Jest/Vitest layer in the backend.

## Commands

```bash
# Run the backend suite
npm test

# Run one file or one pattern
npm run test --workspace @zheta/backend -- src/services/pythonRunner/mockRunner.test.ts

# Run with the Node coverage reporter
npm run test:coverage

# Type-check the whole workspace before sending a change
npm run typecheck
```

The root `npm test` currently runs the backend workspace. Frontend and container
suites are planned below and should be added to the root script as they land.

## Current layout

Tests live next to their implementation:

```
backend/src/
  routes/*.test.ts                    # HTTP contract tests
  services/**/*.test.ts               # unit and integration tests
  mcp/*.test.ts                       # MCP endpoint/tool tests (planned)
```

- **Route tests** create an Express app with the router under test, listen on an
  ephemeral port, and call it with `fetch`. They assert the shared response
  envelope with the Zod schemas from `@shared`.
- **Service tests** call the service directly with deterministic inputs. Python
  tests spawn the configured interpreter and skip when a prerequisite is missing.
- **Contract tests** validate request and response payloads with the same schemas
  the runtime uses. Do not hand-write envelope shapes in tests.

The suite currently has 59 tests; two SymPy validation tests skip when
`python3` or SymPy is unavailable. A normal run should finish in under five
seconds on a development machine.

## Conventions

- Use `describe`/`it` from `node:test`; do not add a new test framework.
- Use `assert` from `node:assert/strict`.
- Set environment variables before importing modules that read `env.ts`.
  `process.env.PYTHON_RUNNER_MODE = "mock"` at the top of a file is the existing
  pattern for route tests.
- Prefer `127.0.0.1` and port `0` for ephemeral HTTP servers; never depend on a
  fixed port.
- Close HTTP servers and child processes in `after`.
- Keep tests deterministic. Use fixed seeds, fake clocks, or injected
  dependencies instead of sleeping.
- Validate external payloads with shared schemas so a contract change fails
  tests, not just TypeScript.
- Add a regression test with every bug fix. Name the behavior, not the
  implementation (`reports a timeout instead of hanging`).

## Planned suite

The target is a layered suite that can run locally and in CI without Docker for
the fast path.

### Tier 1 - fast unit suite (required on every change)

| Area | What to cover |
| --- | --- |
| Shared schemas | Boundary values, defaults, refinements, and rejected payloads for every request schema |
| Exercise corpus | Every exercise has 120 deterministic generated cases with validated expected outputs (1,680 cases total) |
| Python runner | Mock runner behavior, limits, output truncation, timeout summaries |
| Benchmark | Aggregation, truncation, configuration compatibility, export shape |
| Instrumentation/profiling | Count mapping, block aggregation, incomplete data paths |
| Math analysis | Curve fitting, expression evaluation, unsupported constructs |
| Inference gate | Serialization and timeout behavior |

### Tier 2 - HTTP contract suite

- One test file per router that asserts success, validation errors, `not_found`,
  and error-envelope shapes.
- MCP endpoint: initialize, `tools/list`, a successful `tools/call`, invalid
  arguments, and `GET`/`DELETE` returning `405`.
- Static SPA serving: `/` returns `index.html`, unknown non-API routes fall back
  to the SPA, and `/api/*` still returns JSON.

### Tier 3 - Python integration suite

- Real CPython runs for pass, fail, exception, syntax error, timeout, network
  isolation, filesystem isolation, and output limits.
- Instrumentation, profiling, and benchmarks against known functions with
  stable expected counts and relative growth assertions (not exact timings).
- Optional SymPy suite that skips cleanly when the dependency is absent.

### Tier 4 - end-to-end and container suite

- Frontend smoke tests against a mocked API: load problems, submit a solution,
  poll status, render tabs and charts.
- `docker compose build` and a container health check for `/api/health`, `/`,
  and `/mcp`.
- One same-origin test proving the SPA, API, and MCP share the application port.

## Test environment

| Variable | Test value | Reason |
| --- | --- | --- |
| `NODE_ENV` | `test` | Disables development-only error details |
| `PYTHON_RUNNER_MODE` | `mock` for route tests | Removes CPython from HTTP tests |
| `PYTHON_RUNNER_MODE` | `real` for integration tests | Exercises the actual child process |
| `BENCHMARK_DATA_DIR` | temporary directory | Keeps persisted experiments out of the repo |
| `LITELLM_URL`/`PISTON_URL` | unused in fast tests | Fast tests must not need external services |

Never write benchmark or profiling output into `.data/` during a test run; create
a temporary directory and remove it in `after`.

## Adding a test

1. Put the file next to the implementation as `*.test.ts`.
2. Import the service or router directly, not the whole application, unless the
   test is explicitly an end-to-end test.
3. Build request bodies from fixtures and validate responses with shared schemas.
4. Run `npm test`, then `npm run typecheck`, then `npm run build` when runtime
   wiring changed.

## CI target

A complete CI job should run:

```bash
npm ci
npm run typecheck
npm test
npm run test:coverage
npm run build
```

The container build is a separate, slower job that runs `npm run docker:build`
and a smoke check against the exposed application port.
