# Damba v2 → 9/10 Plan

Goal: lift Damba from **7.5/10** to **9/10** through six focused phases.
Score targets per dimension below are tracked at the end of every phase so we know exactly when we've arrived.

## Scoreboard

| Dimension | Now | Target | Lever |
|---|---|---|---|
| Concept & coherence | 9 | 9 | keep |
| Developer experience | 8 | 9 | Phase 3, 4 |
| **Type safety** | **5** | **9** | **Phase 1 (biggest)** |
| Multi-tenancy | 9 | 9 | keep |
| Error handling | 9 | 9 | keep |
| Realtime | 8 | 9 | Phase 2 (de-static) |
| Queues | 8 | 9 | Phase 2 |
| Database layer | 8 | 9 | Phase 2 (DI) |
| **Testability** | **5** | **8** | **Phase 2 (biggest)** |
| **Documentation** | **7** | **9** | **Phase 4** |
| Packaging | 6 | 8 | Phase 0 |
| (new) Folder hygiene | — | — | Phase 5 |

Weighted average lands at **~9.0** when all targets are hit.

---

## Phase 0 — Stabilize (1 session)

Lock in a clean build/dev story so we stop fighting the toolchain while we refactor.

### Tasks

| # | Task | Files | Done when |
|---|---|---|---|
| 0.1 | Add `dev` export condition so monorepo consumers resolve to source while published consumers get `dist/` | `common/Damba/v2/package.json`, `api/tsconfig.json` (drop ad-hoc path-alias workaround) | `npm run dev` in `api/` works with and without a built `dist/` |
| 0.2 | Restore the original `exports` block, but add `"types": "./index.ts"` for the `default` condition | `common/Damba/v2/package.json` | Publishing-shaped, monorepo-friendly |
| 0.3 | Rebuild `dist/` and commit a `.gitignore` rule for it | `common/Damba/v2/.gitignore`, `tsup.config.ts` | `dist/` no longer in git, `npm run build` works |
| 0.4 | Add `npm run typecheck` script that runs `tsc --noEmit` over the whole framework | `common/Damba/v2/package.json` | `npm run typecheck` exits 0 |
| 0.5 | Add a CI-style local check script: `npm run check` = typecheck + lint + format:check | `common/Damba/v2/package.json` | One command verifies framework health |

### Acceptance criteria
- Fresh clone → `npm install` → `cd api && npm run dev` → server starts. No manual `dist/` cleanup.
- Score impact: Packaging **6 → 8**.

---

## Phase 1 — Type safety overhaul (3–4 sessions)

The biggest score lever. Replace `any` defaults with real generics that flow from user code into the framework.

### 1A. Type the request/response surface (session 1)

| # | Task | Files |
|---|---|---|
| 1A.1 | Introduce `DEventOf<TReq, TRes, TNext>` aliasing `DEvent<TReq, TRes, TNext>` with **default** `Express.Request`/`Response`/`NextFunction` instead of `any` | `service/DEvent.ts` |
| 1A.2 | Add a generic `DExtras<E>` type so `e.in.extras` becomes typed off the user's SPS | `service/IServiceDamba.ts`, `Extras/index.ts` |
| 1A.3 | Re-export `Request`/`Response`/`NextFunction` from a single internal `http.ts` so users have one import for typed handlers | `service/http.ts` (new) |

Acceptance: in a sample handler, hovering `e.in.body` shows `unknown`, hovering `e.in.params.id` after a Zod validator infers `string`.

### 1B. Type the SPS (session 2)

| # | Task | Files |
|---|---|---|
| 1B.1 | Make `IServiceProvider`, `IModule`, `IServiceComplete` carry `<TExtras>` and propagate to `_SPS_INDEX_` | `service/IServiceDamba.ts` |
| 1B.2 | `createService` returns an `api` whose `.extras.<name>` is typed from the extras factory | `service/DambaService.ts` |
| 1B.3 | Type `IDambaParams.modules` as a union/intersection of the SPS types so `Damba.start()` knows the whole shape | `index.ts` |

Acceptance: `api.extras.things.findById` shows the function signature on hover. A typo in `extras.thing.findById` fails to compile.

### 1C. Type DAO + queue context (session 3)

| # | Task | Files |
|---|---|---|
| 1C.1 | Drop `<TDS = any>` defaults on `DambaTypeOrm` / `DambaRepository`; require the user to pass `DataSource` | `dao/DambaDb.ts`, `dao/index.ts` |
| 1C.2 | `DQuery<R>` already typed; add result-typed variants to `QBGetOne`, `QBGetAll` | `dao/DambaDb.ts` |
| 1C.3 | Type `QueueContext` with a user-supplied tenant union (`getKeyPrefix<TTenant>()`) | `service/QueuesBull.ts` |

Acceptance: removing every `any` from the public API of `dao/` and `service/` doesn't add a single `// @ts-expect-error`.

### 1D. Type sockets + policies (session 4)

| # | Task | Files |
|---|---|---|
| 1D.1 | `SocketEventHandler<TPayload>` with payload typed per event name | `service/IServiceDamba.ts`, `IO/DambaIO.ts` |
| 1D.2 | `Policy<TCtx>` so policies can declare what they read from `e` | `policies/index.ts` |
| 1D.3 | Add `tsd`/`vitest type-tests` smoke suite that compiles example handlers | `__type_tests__/` (new) |

Acceptance: `npm run typecheck` over the framework + a fixture project passes with `--strict --noImplicitAny`.

**Score impact: Type safety 5 → 9, DX 8 → 9.**

---

## Phase 2 — De-static the framework (3 sessions)

Remove the global singletons that block testing and multi-instance use.

### 2A. Constructor-injectable registries (session 1)

| # | Task | Files |
|---|---|---|
| 2A.1 | Turn `ServiceRegistry` into a regular class created inside `DambaApp` | `service/ServiceRegistry.ts`, `index.ts` |
| 2A.2 | Pass it down to `DambaRoute`/`DambaRouteDoc` via param, not import | `route/DambaRoute.ts`, `route/DambaRouteDoc.ts` |
| 2A.3 | Keep a back-compat `ServiceRegistry._init()` that delegates with a deprecation log | `service/ServiceRegistry.ts` |

### 2B. DAO becomes per-app, not per-process (session 2)

| # | Task | Files |
|---|---|---|
| 2B.1 | `DambaRepository.init(ds)` returns an instance; cache by `ds` object identity, not statically | `dao/index.ts`, `dao/DambaRepository.ts` |
| 2B.2 | `DambaTypeOrm.get` keyed on the `DT` constructor + env, but instances are owned by the caller | `dao/DambaDb.ts` |
| 2B.3 | `DambaApp` holds the repository instance; helpers access via `app.repository` | `index.ts`, `config/IAppConfig.ts` |

### 2C. Damba.shutdown + multi-instance (session 3)

| # | Task | Files |
|---|---|---|
| 2C.1 | Add `Damba.shutdown()` that closes server, sockets, queues, DB | `index.ts` |
| 2C.2 | Allow `new DambaApp(params)` without going through the static singleton | `index.ts` |
| 2C.3 | Document the static `Damba.start()` as a convenience wrapper | `README.md` |
| 2C.4 | Write the first integration test that boots two `DambaApp` instances in one process | `__tests__/multi-instance.test.ts` (new) |

**Score impact: Testability 5 → 8, Realtime 8 → 9, Queues 8 → 9, Database layer 8 → 9.**

---

## Phase 3 — Decompose `IAppConfig` (1 session)

`config/IAppConfig.ts` is one giant interface mixing session, CORS, sockets, queues, helper injection, lifecycle.

| # | Task | Files |
|---|---|---|
| 3.1 | Split into `config/CorsConfig.ts`, `SessionConfig.ts`, `SocketConfig.ts`, `DocsConfig.ts`, `LifecycleConfig.ts`, `HelperConfig.ts` | `config/*` |
| 3.2 | `IAppConfig` composes those with intersection types — no behavioral change | `config/IAppConfig.ts` |
| 3.3 | Add a `defineAppConfig()` helper for autocompletion | `config/defineAppConfig.ts` (new) |
| 3.4 | Update `api/src/config/app.config.ts` to use `defineAppConfig({...})` | `api/src/config/app.config.ts` |

Acceptance: a new contributor scanning the config folder can tell what each piece does in under a minute.

**Score impact: DX 8 → 9, perceived quality.**

---

## Phase 4 — Documentation deep-dive (2 sessions)

`dao/README.md` is a model. Replicate that quality for the rest.

### 4A. Long-form guides (session 1)

| # | Task | Files |
|---|---|---|
| 4.1 | `service/README.md` — full guide on `createService`, behaviors, extras, `api.extras.*`, the extras-of-extras pattern | `service/README.md` (new) |
| 4.2 | `route/README.md` — explain `"VERB@/path"` keys, Zod validators, timeouts, middlewares chain | `route/README.md` (new) |
| 4.3 | `policies/README.md` — `applyPolicies`, `policyMiddleware`, `allPolicies`, `anyPolicy` with examples | `policies/README.md` (new) |
| 4.4 | `IO/README.md` — sockets, registry, request IDs, the auth handshake | `IO/README.md` (new) |
| 4.5 | `service/QUEUES.md` — `runWithQueueContext`, tenant sharding, BullMQ wiring | `service/QUEUES.md` (new) |

### 4B. Reference & examples (session 2)

| # | Task | Files |
|---|---|---|
| 4.6 | Rewrite the top-level `README.md` with a real end-to-end example (entity → service → docs) | `README.md` |
| 4.7 | Add a `docs/recipes/` folder: pagination, soft-delete, multi-tenant query, socket room emit, BullMQ worker | `docs/recipes/*.md` (new) |
| 4.8 | Move `ANALYSIS.md` and this plan into a `docs/internal/` folder so the root stays clean | `docs/internal/` |
| 4.9 | Add a docs index in `README.md` linking everything | `README.md` |

**Score impact: Documentation 7 → 9.**

---

## Phase 5 — Cleanup & polish (1 session)

Cosmetic but visible quality signals.

| # | Task | Files |
|---|---|---|
| 5.1 | Decide on casing: kebab-case folders (`io/`, `ui/`, `extras/`, `redis/`) or stay PascalCase. Pick one. | folder renames |
| 5.2 | Remove empty `Redis/` and `security/` folders (or fill them) | folder removals |
| 5.3 | Audit `D`-prefix consistency: either prefix everything in the public API or drop the prefix from outliers | broad |
| 5.4 | Verify every `@/*` re-export in `index.ts` actually points somewhere — kill dead exports | `index.ts` |
| 5.5 | Run `prettier --write` + `eslint --fix` over the whole framework | all |

**Score impact: Polish, perceived quality.**

---

## Sequencing & dependencies

```
Phase 0  ──►  Phase 1  ──►  Phase 2  ──►  Phase 3  ──►  Phase 5
                 │                            │
                 └────────► Phase 4 ◄─────────┘
```

- Phase 0 must come first (unblocks everything).
- Phase 1 unlocks Phase 2 (types make the de-static refactor safe).
- Phase 4 (docs) can run in parallel with Phase 2/3 once the type surface is stable.
- Phase 5 is last so we don't churn folder layout while refactoring.

## How we'll work session-by-session

For each phase I'll:
1. Open the relevant files together.
2. Propose the smallest atomic change for the task.
3. Run `npm run typecheck` (and `npm run dev` where relevant) before/after.
4. Commit with a focused message like `damba: type DEvent generics (1A.1)`.
5. Tick the task in this file.

If a task explodes in scope, we split it and add a sub-task here. If a phase is taking too long, we descope to the smallest cut that still moves the score and ship.

## Risks & how we'll handle them

| Risk | Mitigation |
|---|---|
| Generic propagation breaks API consumers across the monorepo | Keep `<...= any>` defaults as a transitional fallback during Phase 1; tighten in a follow-up after `api/` compiles |
| De-staticization breaks AgentModule / workers | Phase 2 lands behind a feature flag (`DAMBA_STATIC_BACKCOMPAT=true`) until the api package is migrated |
| Docs drift again | Add a `docs:check` script in Phase 4 that fails CI if a publicly exported symbol has no README mention |
| Folder rename creates merge hell | Save Phase 5 for last; do it in one commit on a clean branch |

## Tracking

Tick boxes as we go. Each phase ends with a one-line note here (date, commit SHA) so the plan doubles as a changelog.

- [ ] **Phase 0** — Stabilize
- [ ] **Phase 1** — Type safety overhaul
  - [ ] 1A — Request/response surface
  - [ ] 1B — SPS typing
  - [ ] 1C — DAO + queue context
  - [ ] 1D — Sockets + policies
- [ ] **Phase 2** — De-static
  - [ ] 2A — Registries
  - [ ] 2B — DAO per-app
  - [ ] 2C — shutdown + multi-instance
- [ ] **Phase 3** — `IAppConfig` decomposition
- [ ] **Phase 4** — Docs deep-dive
  - [ ] 4A — Long-form guides
  - [ ] 4B — Reference & examples
- [ ] **Phase 5** — Cleanup & polish

## What to do next

Start Phase 0, task **0.1** — fix the `package.json` `exports` so monorepo consumers resolve to source and published consumers get `dist/`. Ping me when you want to begin and we'll do it together.
