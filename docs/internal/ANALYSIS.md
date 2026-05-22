# Damba v2 — Framework Analysis

> Schema-driven Express framework with auto-generated CRUD, behaviors, policies, BullMQ queues, and Socket.io realtime.

**Overall rating: 7.5 / 10**

A genuinely ambitious framework with a coherent core philosophy and several smart abstractions (DEvent, behaviors/extras, queue context, policy composition). Held back from a higher score by heavy `any` usage in the public API, a couple of architectural rough edges (singleton DAO/Damba instances), and incomplete documentation around the less obvious primitives.

---

## What Damba v2 actually is

A **batteries-included backend framework** built on top of Express + TypeORM + BullMQ + Socket.io. You declare entities and a *Service Provider Index* (a map of route mounts to service objects). `Damba.start()` wires the rest:

```
Schemas / Entities  →  Services (SPS)  →  Auto Routes + Docs + Realtime + Queues
```

The framework is the orchestration glue. Your code stays focused on **service handlers (behaviors)** and **shared request-scoped helpers (extras)**.

## Architecture in one diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                       Damba.start(params)                        │
│  ─ assertValid → registerMiddleware → registerDocs               │
│    → registerRoutes → registerErrorHandler → launch              │
└──────────────────────────────────────────────────────────────────┘
            │
            ├── modules: IModule[]
            │      └── services: IServiceProvider           ◄── you write these
            │             └── "POST@/items": { behavior, extras, middleware, config }
            │
            ├── ServiceRegistry (singleton)                 ◄── tracks all services
            ├── DambaRoute    → Express routers + Zod       ◄── route generation
            ├── DambaRouteDoc → auto API docs               ◄── OpenAPI-ish
            ├── DambaIO       → Socket.io + auth + tenant   ◄── realtime
            ├── QueuesBull    → BullMQ + AsyncLocalStorage  ◄── multi-tenant queues
            ├── DambaRepository (singleton)                 ◄── TypeORM DAO wrapper
            └── errors/createErrorHandler                   ◄── normalized JSON errors
```

## Core primitives

| Primitive | What it does | Verdict |
|---|---|---|
| **`DEvent { in, out, go }`** | Replaces `(req, res, next)` with a single object. Handlers return values, no manual `res.send`. | ✅ Clean. Worth the small learning curve. |
| **Service Provider Index** | Map keyed by `"VERB@/path"` → behavior + extras + middleware. Composed at startup. | ✅ Declarative, debuggable. |
| **Behaviors** | Handler factories `(api) => DEventHandler`. Pre/post chains. | ✅ Smart. Enables DI-like patterns. |
| **Extras** | Functions attached to `req.extras.<service>.<fn>()`. Shared logic across handlers. | ⚠️ Powerful but the `extras-of-extras` pattern is undocumented. |
| **`DambaRepository`** | Singleton DAO with `DSave`, `DGet1`, `DGetPage`, `QBGetOne`, etc. Wraps TypeORM. | ✅ Well-documented (see `dao/README.md`). |
| **Policies** | `applyPolicies(e, p1, p2)` short-circuits with normalized JSON. | ✅ Tight, composable. |
| **DambaError hierarchy** | 10 typed errors → consistent `{ ok, code, message, details }` JSON. | ✅ Industry-standard shape. |
| **Queue context (ALS)** | Per-request `tenant` + `correlationId` propagated via `AsyncLocalStorage`. | ✅ This is the standout feature. |
| **DambaIO** | Socket.io wrapper with auth, tenant binding, per-socket request IDs. | ✅ Real multi-tenant realtime. |
| **Auto docs UI** | `/api/docs` and `/extras/docs` mounted by default. | ✅ Lowers ceremony. |

## Scoring breakdown

| Dimension | Score | Notes |
|---|---|---|
| **Concept & coherence** | 9/10 | "Schemas → Services → Routes → Docs" is genuinely a clean mental model and the code follows it. |
| **Developer experience** | 8/10 | Declarative routes, auto-docs, single `Damba.start()` entry. Solid for users who learn the conventions. |
| **Type safety** | 5/10 | `any` is everywhere in the public API (`IDambaParams<DS = any>`, `DEvent<REQ=any,...>`). Generics exist but rarely propagate. Refactoring is risky. |
| **Multi-tenancy** | 9/10 | First-class via `AsyncLocalStorage` in `QueuesBull` and socket binding. Tenant + correlation flow through HTTP → queues → sockets. |
| **Error handling** | 9/10 | Operational-vs-unexpected distinction, structured codes, sync/async handler catching. Genuinely well-designed. |
| **Realtime** | 8/10 | DambaIO does the work that's usually copy-pasted. Auth, registry, requestId per call, graceful disconnect. |
| **Queues** | 8/10 | BullMQ sharding helpers + ALS context is a clever pattern. |
| **Database layer** | 8/10 | Wide API (`DSave`, `DGetPage`, `QBGetOne`, soft-delete/restore). Documented. Singleton init is a smell. |
| **Testability** | 5/10 | Static singletons (`Damba.instance`, `DambaRepository`, `ServiceRegistry._init`) hurt isolation. |
| **Documentation** | 7/10 | README is shallow but `dao/README.md` and the project's `CLAUDE.md` are great. Behaviors/extras lack a long-form guide. |
| **Packaging** | 6/10 | `tsup` build, `exports` map, subpath imports — modern. But the same package is consumed from source in the monorepo, which caused real duality bugs (see "Known pitfalls"). |

## Strengths

1. **Single coherent abstraction.** `DEvent` + behaviors + extras is a real opinion, not a thin Express wrapper.
2. **Multi-tenancy isn't bolted on.** Tenant + correlation propagate through HTTP → queues → sockets via `AsyncLocalStorage`. Most frameworks make you build this yourself.
3. **Error handling is production-grade.** Status codes, machine codes, sync/async catching, operational distinction, 404 catch-all.
4. **Auto docs.** `/api/docs` and `/extras/docs` mount automatically — discoverability for free.
5. **Configurable, not magical.** `IAppConfig` lets you swap CORS, body parsing, session, socket launch, lifecycle handlers.

## Weaknesses

1. **`any` overuse.** Public types like `IDambaParams<DS = any>`, `DEvent<REQ = any, RES = any, NEXT = any>`, and `extras: any` make IDE help thinner than it should be. A real `DEvent<Request, Response, NextFunction>` with typed `extras` would lift DX significantly.
2. **Static singletons everywhere.** `Damba.instance`, `DambaRepository`, `ServiceRegistry._init()`, `SocketRegistry.init`. Makes test isolation, multiple-app scenarios, and HMR rough.
3. **Source-vs-`dist` duality.** Path alias `@Damba/*` → source files, but bare `import Damba from '@Damba/v2'` resolves through `package.json` to `dist/`. Same private-field-bearing types declared in two places → "have separate declarations of a private property" errors. Fixed by pointing `main`/`types` at `./index.ts` for monorepo dev.
4. **`config/IAppConfig.ts` is sprawling.** One file holds session, CORS, sockets, queues, lifecycle hooks, helper injection. Worth splitting.
5. **`ServiceRegistry._init()` global reset.** Re-running `Damba.start()` mutates global state in surprising ways.
6. **Mixed naming.** `Ui/`, `IO/`, `dao/`, `Extras/`, `Redis/`, `mail/` — inconsistent casing across folders. `D`-prefixed types (`DEvent`, `DSave`, `DGet1`) alongside non-prefixed (`Policy`, `Behavior`) is a minor cognitive tax.
7. **Empty `Redis/` and `security/` folders.** Suggests in-flight work that wasn't trimmed.

## Known pitfalls (and fixes)

| Pitfall | Symptom | Fix |
|---|---|---|
| Source/dist type duality | `TS2322: 'X' is not assignable to 'X'. Have separate declarations of a private property '_dsPromise'` | Point `package.json` `main`/`types` at `./index.ts`, remove `dist/` while developing in-monorepo. Rebuild before publish. |
| Em-dash in `.ps1`/`.bat` consumed by Win PS 5.1 | `TerminatorExpectedAtEndOfString` parser error | Use ASCII or save the file as UTF-8 **with BOM**. |
| Stale `dist/` referenced by `exports` | `Cannot find module 'damba-framework/...'` | Either rebuild or remove the `exports` block during dev. |
| `Damba.start()` called twice | Second call returns the cached instance silently | Check `Damba.getInstance()` explicitly; don't reset. |

## Recommendations to reach 9/10

1. **Eliminate `any` from public types.** Make `DEvent`, `IModule`, `IServiceProvider` carry real generics; let `ExtrasMap` be inferred from the SPS.
2. **Drop static singletons.** Inject `DambaRepository`, `ServiceRegistry`, `DambaIO` through the `DambaApp` instance. Singletons are fine *internally* but not as the only access path.
3. **Split `IAppConfig`.** `CorsConfig`, `SessionConfig`, `SocketConfig`, `DocsConfig`, `LifecycleConfig` — each in its own file, composed at the top level.
4. **Document the extras-of-extras pattern.** It's powerful but invisible.
5. **Decide source-or-`dist` for monorepo consumers.** Add a `dev` exports condition that points at `.ts` source, keep `dist` for published consumers.
6. **Clean up the framework folder.** Empty `Redis/`, `security/` → remove or fill. Decide on casing.
7. **Add a `Damba.shutdown()` / test harness.** Lets tests boot/teardown an isolated app.

## When to use Damba v2

**Pick it when you want:**
- A multi-tenant Express app with realtime + queues from day one.
- Auto-generated CRUD + API docs + queue context for free.
- Opinionated structure (entities → services → routes) you can lean on.

**Skip it when you need:**
- Tight type safety on every handler input/output.
- Lightweight, minimal-dependency code (Damba pulls Express, TypeORM, BullMQ, Socket.io, NATS, passport, etc.).
- Multiple isolated app instances in one process (e.g., for tests) — the singletons fight you.

## Final word

Damba v2 is **better than its README sells it as**. The queue context, error hierarchy, and DEvent abstraction reflect real production thinking. With tighter generics and fewer statics, it could comfortably sit at 9/10. As shipped today, it's a **solid 7.5** — an opinionated, productive framework for the specific shape of app it's designed for.
