# Changelog

All notable changes to `damba-v2`.

## 3.0.0 — 2026-12-10

> Release status: see [`docs/RELEASE_2.0_CHECKLIST.md`](./docs/RELEASE_2.0_CHECKLIST.md).
> A security review of this version is in [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md);
> its high-severity findings must be closed or accepted before publishing.

### Security (breaking)

See [`docs/SECURITY_AUDIT.md`](./docs/SECURITY_AUDIT.md).

- **CRUD routes are off by default.** `DefaultDCrudValues` disables every
  action; use the new `EnabledDCrudValues` and add `middlewares` to expose them.
- **Sockets:** `userId` / `tenantId` from the client handshake are ignored. Set
  `socket.authenticate` in `AppConfig` to verify the token and supply them.
- **Removed `secretKeyCommon`** from `auth/AuthMiddleware`.
- `GenTokenJwt` default lifetime is now really 31 days (it was read as
  milliseconds); `ex` accepts `string | number`. Expired tokens answer 401.
- `CorsConfig.corsOptions.checkOrigin` is now applied (as `origin`).
- Docs UIs are not mounted by default when `NODE_ENV=production`.
- `X-Powered-By` header disabled.
- `synchronize` defaults to `false` when `NODE_ENV=production`.
- `DambaIO.init` returns one instance per app; `DambaHttp` no longer logs
  tokens and sends headers correctly; the `mail/` folder is removed from the package (no
  `damba-v2/mail` export, no `nodemailer` dependency); the framework never used it.
- Fixed two stale imports that broke `npm run typecheck`.
- **Behavior keys written `"VERB@/path"` (the documented form) were mounted at
  the wrong URL** (`/api/users/POST` instead of `/api/users`): the verb was
  added twice. The verb prefix is now stripped before registration.
- **Service names without a leading slash** (`name: "users"`) were never
  reachable (Express needs `/users` as mount path); the mount path is now
  normalized. `IModule` and `IServiceProvider` are exported from the root.
- `QUEUE_SHARDS` has a single default (3) for listeners and `enqueue`; it was
  3 for listeners and 128 for producers, so jobs could target a shard with no
  listener.

### License

- **Relicensed from MIT to Apache-2.0.** `LICENSE` now contains the Apache
  License 2.0 text and a `NOTICE` file is shipped with the package. Versions
  published earlier remain under MIT.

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
  - `damba-v2/IO/...` → `damba-v2/io/...`
  - `damba-v2/Ui` → `damba-v2/ui`
  - `damba-v2/Extras` → `damba-v2/extras`
  - `damba-v2/Entity/...` → `damba-v2/entity/...`
  - `damba-v2/Registry/...` → `damba-v2/registry/...`
- **Latent generic-propagation bug in `ServiceConfig.crud.*` fixed.**
  `CrudHandler` references inside `ServiceConfig<REQ, RES, NEXT>` now
  propagate the generics. Previously the references were bare, silently
  working only because both sides defaulted to `any`.
- **Removed empty `Redis/` and `security/` folders** from the package tree.

### Added

- **`defineAppConfig<DS>({ ... })`** helper (`damba-v2/config/defineAppConfig`)
  for idiomatic consumer config literals with full inference.
- **`IAppConfig` decomposed** into six focused per-concern modules:
  `CorsConfig`, `SessionConfig`, `SocketConfig`, `DocsConfig`,
  `LifecycleConfig`, `HelperConfig`. All re-exported from
  `damba-v2/config/IAppConfig` for back-compat.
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
2. Update any `damba-v2/{IO,Ui,Extras,Entity,Registry}/...` imports to
   their lowercase forms.
3. Optionally remove your `import "dotenv/config"` — the framework loads it.
4. If you typed `appConfig` explicitly, switch to
   `defineAppConfig<DataSource>({ ... })` for better inference.

### Internal

- Phased work documented in `docs/internal/PLAN_9_OF_10.md` and
  `docs/plan/PHASE_*_*.md`.
- `common/Damba/v2/docs/internal/ANALYSIS.md` captures the original audit.
