# AGENTS.md

## Stack

- npm workspace with four projects: `backend`, `frontend`, `shared`, and the root.
- Backend: Node.js + Express 5 + TypeScript (ESM), `tsx` for development, `tsup` for builds.
- Frontend: React 19 + Vite + TypeScript.
- Shared: Zod schemas and API contracts consumed by both sides.
- Zod is pinned to **4.6.7** in every package manifest and in the root `overrides`. The backend, frontend, and shared packages must always resolve to the same Zod version.
- TypeScript is strict. Do not use `any`; prefer `unknown` plus narrowing.

## Commands

Run commands from the repository root.

```bash
npm install
npm run dev:backend
npm run dev:frontend
npm run typecheck
npm test
npm run test:coverage
npm run build
npm run docker:build
npm run docker:up
npm run docker:down
npm run docker:export
```

Package-specific commands:

```bash
npm run dev --workspace @zheta/backend
npm run typecheck --workspace @zheta/backend
npm run build --workspace @zheta/backend
npm run typecheck --workspace @zheta/shared
```

- Use npm only. Commit the root `package-lock.json`; do not add other lockfiles or install packages with another package manager.
- Never update Zod in only one package. Change the version in every package manifest and the root `overrides`, then run `npm install`.

## Repository layout

```
backend/src/
  config/         # environment and app configuration
  controllers/    # HTTP layer
  services/       # business logic
  routes/         # Express route wiring
  mcp/            # MCP server and tool registration
  middleware/     # cross-cutting request/error handling
  utils/          # small reusable helpers
  types/          # backend-only types
  templates/      # copy-paste templates, never compiled
  index.ts        # app + HTTP server bootstrap

shared/src/
  schemas/        # Zod schemas and z.infer types
  api/            # request/response contracts and response helpers

frontend/src/     # React application

docker/           # single-app Dockerfile and Piston bootstrap
docs/             # development, testing, and domain documentation
litellm/          # editable LiteLLM proxy config
docker-compose.yml
```

### Request flow

```
route (validation middleware) -> controller -> service -> (other services / data access)
```

- Routes only wire methods, paths, validation middleware, and controllers.
- Controllers are thin: consume validated input, call services, return a shared response.
- Services contain business logic and never receive or return Express `Request`/`Response` objects.
- Middleware handles cross-cutting concerns and forwards errors.
- `config/env.ts` validates environment variables at startup.
- Cross-boundary types and schemas belong in `shared`, not in `backend/src/types`.
- MCP tools reuse the same services and shared Zod shapes as the HTTP routes. Do not duplicate validation or response envelopes in `backend/src/mcp/`.

## MCP

- `backend/src/mcp/server.ts` registers tools; `backend/src/routes/mcpRoutes.ts` wires the `/mcp` endpoint.
- The endpoint is stateless Streamable HTTP and accepts `POST` only. Do not add in-memory session state without updating the transport and tests.
- Add a tool only when it maps to an existing service or a clearly scoped new one; keep tool descriptions short and input schemas inferred from `@shared`.

## Domain folder rule

Controllers and services are grouped by category/domain:

```
backend/src/controllers/<category>/<file>.ts
backend/src/services/<category>/<service>.ts
```

- Category names are singular, lowercase, and camelCase when multiword: `health`, `user`, `studyPlan`.
- **Small domain:** keep one controller file and one `service.ts` per category.
  - `controllers/health/healthController.ts`
  - `services/health/service.ts`
- **God file:** if a file has multiple unrelated actions, exceeds roughly 150-200 lines, or mixes responsibilities, split it by action or responsibility.
  - `controllers/user/createUser.ts`, `controllers/user/updateUser.ts`
  - `services/user/createUser.ts`, `services/user/getUser.ts`
- If a domain is small and a single file cleanly uses all its services/controllers, keep it as one file. Do not create empty layers or one-line files without a reason.
- A shared `service.ts` is acceptable for a small domain; split only when it stops being cohesive.

## Templates

`backend/src/templates/` contains copy-paste starting points:

- `controller.template.ts`
- `service.template.ts`
- `route.template.ts`

Rules:

- Templates are **stale examples**, not application code.
- They are excluded from TypeScript checking via `backend/tsconfig.json` (`exclude: ["src/templates"]`) and are not `tsup` entry points.
- Never import from `src/templates`, and never register template routes in the app.
- Copy a template into its destination, rename it using the project naming rules, and replace all placeholder types/imports.
- Do not "fix" templates to match a specific category; keep them generic.

## Imports and aliases

- Backend and frontend can import the shared package directly through the `@shared` alias:
  - `@shared` -> `shared/src/index.ts`
  - `@shared/*` -> `shared/src/*`
- Prefer:
  ```ts
  import { healthQuerySchema, success, type HealthResponse } from "@shared";
  import { healthQuerySchema } from "@shared/schemas/health.schema";
  ```
- The backend alias is configured in `backend/tsconfig.json`; the frontend alias is configured in `frontend/tsconfig.app.json` and `frontend/vite.config.ts`.
- Use `import type` for type-only imports (`verbatimModuleSyntax` is enabled).
- Use relative imports inside a package, and never reach into another package's internals with `../../shared/...`; use `@shared`.
- Prefix Node built-ins with `node:` (e.g. `node:http`).

## Shared response contract

Every JSON response, including controller responses and errors, must follow:

```ts
{
  status: "success" | "error" | "not_found",
  data: T | JSON
}
```

Use the helpers from `@shared`:

```ts
success(data)          // { status: "success", data }
error(data)            // { status: "error", data }
notFound(data)         // { status: "not_found", data }
custom(status, data)   // custom status value
```

- Controllers must return `success(...)` through a typed `Response<ApiResponse<T>>`.
- The central error middleware returns `error(...)`.
- The 404 middleware returns `notFound(...)`.
- Set the HTTP status with `res.status(...)`; the envelope `status` field is separate from the HTTP status code.
- Do not return bare objects, raw `{ message }` payloads, or provider-specific error shapes.
- Error payload shape is `{ message: string, details?: unknown }`.

## Schemas and API contracts

- Zod schemas live in `shared/src/schemas/<category>.schema.ts`.
- Request types and response types live in `shared/src/api/<category>.api.ts`.
- Request types must be inferred from Zod schemas:

  ```ts
  export type HealthRequest = z.infer<typeof healthQuerySchema>;
  ```

- Response types must use the shared envelope:

  ```ts
  export type HealthResponse = ApiResponse<HealthData>;
  ```

- Export new schemas/types from the relevant `index.ts` barrels.
- Validate all external input (body, query, params) with the shared schemas. Validation happens in the route definition, not in the controller.
- Use `validateBody(schema)`, `validateQuery(schema)`, or `validateParams(schema)` from `middleware/validateMiddleware.ts` before the controller:

  ```ts
  healthRouter.get("/", validateQuery(healthQuerySchema), healthCheck);
  ```

- Controllers read the parsed values through `getValidatedBody<T>(req)`, `getValidatedQuery<T>(req)`, or `getValidatedParams<T>(req)` from `utils/validatedInput.ts`.
- Validation failures are forwarded as `HttpError` to the central error middleware; controllers do not need `safeParse` or validation `try/catch`.
- Do not trust raw `req.body`, `req.query`, or `req.params` unless the route has the matching validation middleware.
- Use `HttpError` (or `next(error)`) for expected HTTP failures. Express 5 forwards rejected promises to the error middleware automatically.

## Naming convention (Airbnb-based)

- `camelCase`: variables, functions, parameters, object properties, local constants, schema identifiers.
- `PascalCase`: classes, type aliases, interfaces, enums, React components.
- `UPPER_SNAKE_CASE`: exported immutable constants and module-level constant maps (e.g. `STATUS`, `SERVICE_NAME`).
- Boolean names read as predicates: `isReady`, `hasAccess`, `shouldRetry`, `canEdit`.
- No leading/trailing underscores and no dunder names. Avoid single-letter names except short loop indices.
- Names must be descriptive and pronounceable; do not abbreviate domain terms inconsistently.
- File names are camelCase with a role suffix: `healthController.ts`, `healthRoutes.ts`, `httpError.ts`, `requestLoggerMiddleware.ts`.
- Domain folders are singular and lowercase: `controllers/health/`, `services/health/`.
- Schema identifiers use a `Schema` suffix: `healthQuerySchema`. Inferred types drop it and use PascalCase: `HealthQuery`.
- Tool configuration files keep their required names (`tsup.config.ts`, `vite.config.ts`, `eslint.config.js`).
- Template files use the `.template.ts` suffix because they are not part of the build.
- API paths use kebab-case; use plural nouns for resource collections.

## Docker and integrations

- `docker-compose.yml` is the source of truth for the local integrated stack. `docker-compose.prod.yml` is the production stack (app bound to localhost, optional edge/AI/sandbox profiles).
- `.github/workflows/publish-image.yml` publishes `ghcr.io/asterki/zheta` on pushes to `main` and tags.
- Docker builds use the repository root as context because they need the npm workspace and `shared`.
- Application image: `docker/app.Dockerfile`, multi-stage. It builds the backend with `tsup` and the frontend with Vite, then runs one Express process that serves the SPA, `/api/*`, and `/mcp` on port 3000.
- Production dependencies are installed with `npm install --omit=dev` in the runtime stage. `FRONTEND_DIR` points to the copied SPA (`/app/public`).
- The image is tagged `zheta-app:latest`. Export it with `npm run docker:export`; output goes to `dist/images/zheta-app.tar.gz`.
- LiteLLM and Piston remain separate services because they need their own processes, images, and volumes.
- Compose ports and provider keys come from the root `.env`. Keep `.env.example` updated.
- `litellm/config.yaml` is the editable model registry. Add models under `model_list`; never commit provider keys there. Use `os.environ/VAR` references and pass values through compose.
- The OpenCode Go gateway entry uses `OPENCODE_API_KEY` and exposes `deepseek-v4.1-flash`. Keep it configured through the environment, never inline.
- LiteLLM is exposed at `http://localhost:4000` and uses the OpenAI-compatible `/v1` API. Do not hardcode a different gateway URL in the backend; use `LITELLM_URL`.
- Piston runs privileged because it sandboxes code with namespaces and cgroups. Do not remove `privileged: true` without replacing its isolation mechanism.
- Piston packages are installed into the `piston_packages` volume. Extend `PISTON_PACKAGES` in `.env` instead of installing packages manually inside the container.
- Backend integration URLs (`PISTON_URL`, `LITELLM_URL`, `LITELLM_MASTER_KEY`) are validated in `backend/src/config/env.ts`. Add new integration variables there and to `backend/.env.example`.
- Never bake `.env` files or secrets into images. `.dockerignore` excludes environment files and workspace build output.

## Other constraints

- Backend modules use named exports. Do not add default exports unless a tool requires one.
- Keep one responsibility per file. Split files before they become god files.
- Do not duplicate response wrappers, schema shapes, or status strings; import them from `@shared`.
- Do not commit `.env` files. Keep `.env.example` and `backend/.env.example` updated with every required variable.
- Tests use `node:test` and are colocated as `*.test.ts`. Add regression tests with fixes and run `npm test` before finishing.
- Backend output goes to `backend/dist` and is built by `tsup`; never edit generated files.
- `shared` is consumed as TypeScript source. Do not add a build step or import from `shared/dist`.
- Keep comments useful and sparse. Explain why, not what.
- Before finishing a change, run `npm run typecheck` (and `npm run build` when changing build/runtime wiring).
