# Zheta frontend

React 19 + Vite + TypeScript client for the Zheta analysis workspace.

## Development

Run the backend in one terminal and the frontend in another:

```bash
# repository root
npm run dev:backend
npm run dev:frontend
```

The Vite dev server runs at http://localhost:5173. The backend defaults to
http://localhost:3000.

Set a different API origin with `frontend/.env.local`:

```bash
VITE_API_BASE_URL=http://localhost:3000
```

Leave it empty for same-origin requests. The production image serves the built
SPA from the backend, so same-origin is the default deployment.

## Scripts

```bash
npm run dev --workspace zheta-frontend
npm run typecheck --workspace zheta-frontend
npm run build --workspace zheta-frontend
npm run lint --workspace zheta-frontend
npm run preview --workspace zheta-frontend
```

`build` runs `tsc -b` and then Vite. Build output goes to `frontend/dist`.

## Exercises and free mode

`src/data/problemLibrary.ts` is the source of the exercise library. It currently
contains 14 exercises grouped by topic (arrays, strings, searching, dynamic
programming, stacks, sorting, and math) plus a `free-form` mode.

- The selector lists the library and a **Código libre** option.
- Free mode skips the exercise signature check and uses a generic `libre.py`
  starter file, so any Python code can be submitted.
- Drafts are still stored per selection id, including the free-form id.
- Each exercise ships with 120 deterministic test cases generated in
  `src/data/testCaseLibrary.ts`; the mock job summaries use all 120 so test
  counters, pass rates, and metrics have a representative sample size.
- The block panel is line-oriented: each block shows its source lines, input
  dimensions such as `n = len(arr)` or `n = len(grid)`, and best/average/worst
  time plus space complexity.
- `prob-ruta-minima-cuadricula` is the long reference exercise for multi-block
  analysis; it splits a grid-DP solution into eight line ranges with `Θ(n·m)`
  time and space, plus `Θ(n+m)` reconstruction.

## Structure

```
src/
  components/   # screens, panels, tabs, and charts
  data/         # exercise library and free-form mode definition
  hooks/        # draft, polling, analysis, and report hooks
  services/     # API client, problem/job services, mock fixtures
  types/        # frontend-only view models
  utils/        # formatting, constants, Monaco setup
```

- `src/services/apiClient.ts` owns the base URL, timeout, and error shape.
- `src/services/mockData.ts` and `jobService.ts` provide the current mock flow.
- Shared request/response schemas come from `@shared`; do not duplicate backend
  contracts in `src/types`.
- Monaco is bundled locally; do not add a CDN loader.

See [../docs/development.md](../docs/development.md) for the full local setup and
[../docs/testing.md](../docs/testing.md) for the frontend test plan.
