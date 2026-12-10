# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`damba-v2` — an AI-friendly, schema-driven **Express framework** (TypeORM entities + a service map → auto-generated CRUD routes, Zod validation, policies, Socket.io, BullMQ queues, generated API docs). Published to npm as `damba-v2` (author NeuroBit Corp, Apache-2.0).

⚠️ This directory is a **separate git repository** (github.com/bmarcella/Damba) that lives physically inside the parent `agi` monorepo at `packages/damba/` but is excluded from its pnpm workspace. It uses **npm** (`package-lock.json`), not pnpm. Commit/push here, never with the parent repo, and the parent's `CLAUDE.md` rules (pnpm, Angular, `@damba/*` QPath packages) do **not** apply — `damba-v2` is unrelated to `@damba/libxn`.

## Commands

- `npm run typecheck` — `tsc --noEmit` (strict, decorators enabled)
- `npm test` — vitest, `__tests__/**/*.test.ts`, `pool: "forks"` (one process per file, because the BullMQ/registry state is global)
- Single test: `npx vitest run __tests__/registry.test.ts` (add `-t "<name>"` for one case)
- `npm run build` — `tsup` → `dist/` as dual CJS (`.cjs`) + ESM (`.mjs`) + `.d.ts`; `dist/` is gitignored
- `npm run check` — typecheck + prettier check + tests; `npm run format` to fix formatting
- `prepublishOnly` cleans and rebuilds.

## Architecture

Flow: **Schemas/Entities → Services → Routes → Docs.** There is no flat `src/`: each subsystem is a top-level folder, and **there is no DSL magic** (flat, greppable conventions are the point — keep new code in that style).

- `index.ts` — entry. `Damba.start(params)` (static, single process-default instance) wraps `new DambaApp(params, database)`. The `DambaApp` constructor does everything in order: build services/routes/docs from modules → create Express app → middleware (cors, json, urlencoded, session, `call.helper`, queue ALS context from tenant/correlation headers) → docs → routes under `AppConfig.path.basic` → 404 + error handler → `listen` + optional Socket.io (`AppConfig.socket.launch`) → process handlers. `start` fills defaults for `welcome`/`apiDocUi`/`extrasDocUi` and initialises the DB via `AppConfig.databaseConfig.initOrm()` or `params.db`. `shutdown()` is idempotent and times out (10 s default).
- `service/` — core building block. `createDambaService({ service: {name, entity}, behaviors, extras, events, queues })` returns a service module. A **behavior** is a factory `(api?: DambaApi) => async (e: DEvent) => …` registered under a `"VERB@/path"` key (`"POST@/users"`); `e.in` = request data, `e.out` = response, `e.in.extras` = cross-service helpers. `DambaApi` (`DambaApiType.ts`) is the per-service toolkit: repo helpers (`DSave`, `DFindOneById`, …), `env`, `enqueue`. `ServiceRegistry` tracks mounted services; `QueuesBull.ts` holds the AsyncLocalStorage queue context (`runWithQueueContext`, `getKeyPrefix` — tenant sharding).
- `route/` — `DambaRoute` mounts module behaviors/CRUD into the Express router; `DambaRouteDoc` builds the nested API doc from the same modules (docs come from the same declaration as routes).
- `config/` — `IAppConfig` and its decomposed pieces (cors, session, socket, lifecycle, docs, helper); use `defineAppConfig<DS>()` to build one. `config/env.ts` (`dambaEnv`) loads `.env` automatically.
- `dao/` — `DambaRepository` over TypeORM (`init(ds)` returns a fresh instance per call; `getOrInit(ds)` is the WeakMap-cached variant). `IDb.ts`/`DambaDb.ts` hold the `Database<DS>` shape (`{orm, dataSource}`).
- `errors/` — `DambaError` hierarchy (`NotFoundError`, `ValidationError`…) + `createErrorHandler` producing stable JSON shapes. `policies/` — composable authorization (`applyPolicies`, `policyMiddleware`). `auth/` — JWT/Google OAuth + socket auth middleware. `io/` + `registry/` — Socket.io wrapped in the same tenant/correlation context as HTTP (`SocketRegistry` is per-app). `mail/`, `nats/`, `ui/` (HTML doc pages), `entity/`/`model/` (shared types and stereotypes), `extras/`, `helper/`.
- Per-subsystem READMEs (`service/`, `route/`, `policies/`, `io/`, `dao/`, `service/QUEUES.md`) and `docs/recipes/*.md` are the detailed reference; `docs/plan/` + `docs/internal/` are the roadmap/decision logs (written partly in French). `service/README.md` still shows a stale `@Damba/v2` import path — the real package name is `damba-v2`.

## Conventions and gotchas

- **Module system**: ESM-style TS (`moduleResolution: Bundler`, extensionless relative imports). Sub-path imports are public API: `damba-v2/errors`, `/dao`, `/policies`, `/mail`, `/ui`, `/extras`, plus a `./*` wildcard mapping to any built top-level file (e.g. `damba-v2/service/QueuesBull`). The `tsup` `entry` globs in `tsup.config.ts` must cover any new top-level folder or it will not be built/exported; add it to `package.json` `exports` if it needs its own sub-path.
- **Generics**: `REQ`/`RES`/`NEXT` default to Express `Request`/`Response`/`NextFunction` (v2 breaking change from `any`); keep that default on new generic types.
- **No globals for per-app state**: registries, repository and sockets hang off the `DambaApp` instance so tests can run isolated instances (`new DambaApp(params)` rather than the static `Damba.start`). `Damba.start` is a singleton — a second call returns the first instance.
- `express`, `cors`, `body-parser`, `express-session` are bundled dependencies and imported by the framework itself; `typeorm`, `bullmq`, `ioredis`, `socket.io`, `reflect-metadata` are **peer** dependencies (consumer must `import "reflect-metadata"` first).
- Tests use `supertest` + vitest with `globals: false` — import `describe/it/expect` from `vitest`.
- `CHANGELOG.md` records breaking changes under 2.0.0 (unreleased); add entries there for API-visible changes.
