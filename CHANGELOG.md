# Changelog

All notable changes to `damba-framework`.

## 2.0.0 — Unreleased

The 9/10 push: type safety, de-static, config decomposition, batteries-included
boot, full documentation set, lowercase folder hygiene.

### Breaking

- **`IDambaParams` slimmed.** `express`, `cors`, `bodyParser`, and `session`
  are no longer threaded through `Damba.start(...)`. The framework imports
  them itself.
  ```ts
  // before
  await Damba.start({ modules, AppConfig, express, cors, bodyParser, session, db, googleAuth });
  // after
  await Damba.start({ modules, AppConfig, db, googleAuth });
  ```
- **Generic defaults flipped from `any` to Express types.** `DEvent`,
  `DEventHandler`, `Behavior`, `BehaviorsChain`, `BehaviorsChainLooper`,
  `DambaApi`, `DambaApiType`, `ServiceConfig`, `CrudHandler`, `DambaService`,
  `ServiceBuilderParams`, and `Damba.start` all default `REQ` / `RES` / `NEXT`
  to `Request` / `Response` / `NextFunction`. Bare consumer usage now gets
  proper inference instead of `any`.
- **`DambaRepository.init(ds)` returns a fresh instance per call.** Previously
  it locked in the first DataSource and ignored later ones. Use
  `DambaRepository.getOrInit(ds)` for the WeakMap-cached behavior.
- **Folder casing normalized to lowercase.** Update imports:
  - `damba-framework/IO/...` → `damba-framework/io/...`
  - `damba-framework/Ui` → `damba-framework/ui`
  - `damba-framework/Extras` → `damba-framework/extras`
  - `damba-framework/Entity/...` → `damba-framework/entity/...`
  - `damba-framework/Registry/...` → `damba-framework/registry/...`
- **Latent generic-propagation bug in `ServiceConfig.crud.*` fixed.**
  `CrudHandler` references inside `ServiceConfig<REQ, RES, NEXT>` now
  propagate the generics. Previously the references were bare, silently
  working only because both sides defaulted to `any`.
- **Removed empty `Redis/` and `security/` folders** from the package tree.

### Added

- **`defineAppConfig<DS>({ ... })`** helper (`damba-framework/config/defineAppConfig`)
  for idiomatic consumer config literals with full inference.
- **`IAppConfig` decomposed** into six focused per-concern modules:
  `CorsConfig`, `SessionConfig`, `SocketConfig`, `DocsConfig`,
  `LifecycleConfig`, `HelperConfig`. All re-exported from
  `damba-framework/config/IAppConfig` for back-compat.
- **`api.env: DambaEnv`** typed env accessor on every service. Methods:
  `get`, `getOr`, `must`, `bool`, `int`, `all`. Plus standalone `dambaEnv`
  singleton.
- **Framework auto-loads `.env`.** `ConfigHelper.ts` and `config/env.ts`
  side-effect-import `dotenv/config` so any helper that reads `process.env`
  triggers it. Consumers no longer need their own `import "dotenv/config"`
  boilerplate.
- **Per-app handles on `DambaApp`:** `app.registry`, `app.sockets`,
  `app.repository`, `app.database`, `app.appConfig`. Tests can read them
  without going through globals.
- **`DambaApp.shutdown(opts)`** — orchestrates server close, socket
  disconnect, optional user shutdown hook, and DataSource teardown with a
  configurable timeout (default 10 s). Idempotent.
- **`Damba.shutdown(opts)`** — static delegate that clears the singleton so
  a subsequent `Damba.start()` boots fresh.
- **`DambaIOApp.shutdown()`** — disconnects every tracked socket and closes
  the io server.
- **Strict type aliases** alongside the back-compat originals: `DEventOf`,
  `DEventHandlerOf`, `BehaviorOf`, `BehaviorsChainOf`, `DExtrasHandlerOf`,
  `DExtras<TShape>`, plus a shared `service/http.ts` exporting `DRequest`,
  `DResponse`, `DNext`.
- **`ServiceRegistry.reset()` and `SocketRegistry.reset()`** static helpers
  for test teardown.
- **Full documentation set:**
  - `service/README.md` — `createDambaService`, behaviors, extras, CRUD, env
  - `route/README.md` — `VERB@/path` syntax, Zod validators, timeouts
  - `policies/README.md` — `applyPolicies` / `policyMiddleware` composition
  - `io/README.md` — Socket.io handshake, registry, ALS bridge
  - `service/QUEUES.md` — BullMQ wiring, ALS context, sharding
  - `docs/recipes/` — pagination, soft-delete, multi-tenant, socket room
    emit, BullMQ worker
  - Top-level `README.md` rewritten as an end-to-end quickstart with a
    docs index

### Changed

- **`ServiceRegistry`** is a proper instantiable class with typed
  `<TReq, TRes, TNext>` generics. Static `_init()` retained because services
  register at module-load time, before any app exists.
- **`SocketRegistry`** converted from object-literal-over-module-state to a
  class. Static methods forward to a default instance for back-compat.
- **`DambaRepository`** is constructed per-call by `DambaRepository.init` and
  exposed at `app.repository`. The `_instance` static is deprecated.
- **Source/dist type-duality bug fixed** in the framework's `tsconfig` so
  monorepo consumers resolve to source while published consumers see `dist/`.

### Migration

For most consumers the only required changes are:

1. Drop `express`, `cors`, `bodyParser`, `session` from your `Damba.start(...)`
   call.
2. Update any `damba-framework/{IO,Ui,Extras,Entity,Registry}/...` imports to
   their lowercase forms.
3. Optionally remove your `import "dotenv/config"` — the framework loads it.
4. If you typed `appConfig` explicitly, switch to
   `defineAppConfig<DataSource>({ ... })` for better inference.

### Internal

- Phased work documented in `docs/internal/PLAN_9_OF_10.md` and
  `docs/plan/PHASE_*_*.md`.
- `common/Damba/v2/docs/internal/ANALYSIS.md` captures the original audit.
