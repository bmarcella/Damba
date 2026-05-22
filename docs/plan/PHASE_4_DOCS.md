# Phase 4 — Documentation Deep-Dive

**Goal:** match the quality of `dao/README.md` across every primitive. Long-form guides + recipes + a docs index. Make new contributors productive in under an hour.

**Score impact:** Documentation **7 → 9**, DX uplift.
**Time budget:** 2 sessions, ~3 h each.
**Prerequisites:** Phase 1 + 2 complete (docs need stable APIs to describe).
**Branch:** `damba/phase-4-docs`.

## Context — what's missing today

| Subsystem | Today | Needed |
|---|---|---|
| DAO (`dao/`) | Excellent `README.md` with every method | (keep, mild updates) |
| `service/` | Source only | Full guide: `createService`, behaviors, extras, extras-of-extras |
| `route/` | Source only | Guide: `"VERB@/path"` keys, Zod validators, timeouts, middleware chain |
| `policies/` | Source only | Guide: `applyPolicies`, `policyMiddleware`, composition |
| `IO/` (sockets) | Source only | Guide: auth handshake, registries, tenants, request IDs |
| `service/QueuesBull` | Source only | Guide: ALS context, sharding, BullMQ wiring |
| Errors | Mentioned in `CLAUDE.md` | Stand-alone `errors/README.md` with code list + examples |
| End-to-end | `README.md` is sales-y | Full quickstart with entity → service → docs → realtime |
| Recipes | None | A `docs/recipes/` folder for common patterns |

## Sessions overview

```
Session 1 (4A) — Long-form guides per subsystem
Session 2 (4B) — Top-level README rewrite + recipes + index
```

---

## Session 1 — Long-form guides (4A)

### 4.1 — `service/README.md`

**File:** `common/Damba/v2/service/README.md` (new).

Outline:

1. **What a "service" is in Damba.** SPS map, mount path, entity, middleware.
2. **`createService` reference.**
   - Signature, each parameter explained.
   - Lifecycle: when handlers are registered, when extras are bound, when `api.done()` runs.
3. **Behaviors.**
   - `(e: DEvent) => result` vs `(e: DEvent) => result[]`.
   - Throwing vs returning. The framework's error catch.
4. **Extras.**
   - `req.extras.<service>.<fn>` vs `api.extras.<service>.<fn>`.
   - **The extras-of-extras pattern** — the trick where one service's extras call another service's extras. Show a worked example.
5. **The `config` argument.**
   - `timeout`, `description`, `validators` (Zod body/params/query/response).
6. **Middleware chain.**
   - Service-level vs route-level. Order of execution.
7. **Common pitfalls.**
   - Forgetting `api.done()`.
   - Mutating `e.in` (don't).
   - Returning `undefined` from a handler.

Length target: 300–500 lines with code samples.

### 4.2 — `route/README.md`

**File:** `common/Damba/v2/route/README.md` (new).

Outline:

1. **Route key syntax.** `"GET@/users"`, `"POST@/users/:id"`. Why this shape (debuggable, no hidden magic).
2. **Path normalization.** Leading slash, params.
3. **Zod validators.** `config.validators.body | params | query | response`. Show typed body inference.
4. **Timeouts.** `config.timeout.in` / `out`.
5. **Auto-mount paths.** `AppConfig.path.basic` prefix.
6. **The `logRoute` flag.** Useful for debugging missing mounts.

### 4.3 — `policies/README.md`

**File:** `common/Damba/v2/policies/README.md` (new).

Outline:

1. **Policies vs middleware.** When to pick which.
2. **`PolicyResult` shape.** Pass/fail/short-circuit.
3. **`applyPolicies`, `policyMiddleware`, `allPolicies`, `anyPolicy`.** Each with a worked example.
4. **Composing policies with auth.** Combining `auth.check(['user'])` with `requireOwnership(...)`, `requireRole(...)`.
5. **Custom error codes.** `{ ok: false, status, code: 'POLICY_X_FAILED', message: '...' }`.

### 4.4 — `IO/README.md`

**File:** `common/Damba/v2/IO/README.md` (new).

Outline:

1. **DambaIO architecture.** Socket.io wrapper, registry, ALS-propagated context.
2. **Auth handshake.** What lives on `socket.handshake.auth`: `tenantId`, `userId`, `correlationId`, `token`. Validation flow.
3. **`SocketRegistry`.** `addSocket`, `bindUser`, `bindRequest`, `emitToUser`.
4. **Defining socket events alongside services.** `events: { 'chat:send': { handler, middleware } }`.
5. **Tenants & rooms.** Joining a tenant room on connect; emitting to a tenant.
6. **Disconnect & error handling.** Lifecycle hooks.

### 4.5 — `service/QUEUES.md`

**File:** `common/Damba/v2/service/QUEUES.md` (new).

Outline:

1. **Why a separate guide.** Queues are cross-cutting, not service-specific.
2. **The ALS context.** `runWithQueueContext({ keyPrefix, correlationId }, fn)`.
3. **Reading the context.** `getQueueContext`, `getKeyPrefix`.
4. **Tenant sharding.** `shardForTenant`, `shardQueueName`. When sharding helps, when it hurts.
5. **BullMQ wiring.** `QCtor`, `getQueue`, `getQueueEvents`, `RedisConnectionFactory`.
6. **Workers.** How `workers/` consumes queue context to keep tenant + correlation across the wire.
7. **Failure modes.** Lost context (forgot to wrap), shared connections (don't share between Queue and QueueEvents), retries.

### 4.6 — `errors/README.md`

**File:** `common/Damba/v2/errors/README.md` (new).

Outline:

1. **`DambaError` base class.** Why it exists.
2. **Error class table.** (same as in `CLAUDE.md` — extract here, link from `CLAUDE.md`).
3. **Throwing in handlers.** Sync, async, inside extras.
4. **Custom codes + details.**
5. **Operational vs unexpected.** Why `InternalError` sets `isOperational: false`.
6. **Logging behavior.** Per `errorHandler` config.
7. **404 + global error handler.** How they're wired.

### Acceptance — Session 4A

- [ ] Each of the 6 README/MD files exists with ≥ 200 lines of substance.
- [ ] Every public symbol from the subsystem is mentioned at least once.
- [ ] Each file ends with a "common pitfalls" or "anti-patterns" section.
- [ ] Internal cross-links: `service/README.md` links to `route/README.md` and `policies/README.md` etc.

---

## Session 2 — Top-level README + recipes (4B)

### 4.7 — Rewrite `common/Damba/v2/README.md`

Outline:

1. **One-paragraph pitch.** What Damba is, who it's for.
2. **Quickstart — 5-minute boot.** A real Hello World:
   - Install
   - One entity (`User.ts`)
   - One service (`UserService.ts`)
   - `Damba.start()` wiring
   - Curl the auto-generated CRUD
3. **The mental model.** Schemas → Services → Routes → Docs. (Brief; the deep-dive docs handle the rest.)
4. **Documentation index.** Links to every subsystem README.
5. **Configuration.** Link to `config/` and `defineAppConfig`.
6. **Recipes.** Link to `docs/recipes/`.
7. **Compatibility, build, publish.**
8. **License, contributing, internal docs (analysis + plan).**

### 4.8 — `docs/recipes/`

**Folder:** `common/Damba/v2/docs/recipes/` (new). Each file is one focused worked example, 80–200 lines.

| Recipe | Filename |
|---|---|
| Paginated list endpoint | `pagination.md` |
| Soft-delete + restore | `soft-delete.md` |
| Multi-tenant query scoping | `multi-tenant-query.md` |
| Socket room emit (per-user, per-tenant) | `socket-rooms.md` |
| BullMQ worker reading queue context | `bullmq-worker.md` |
| Custom error code & details | `custom-error.md` |
| Policy composition (`auth + ownership`) | `policy-composition.md` |
| Zod validators (body + params + response) | `zod-validators.md` |
| File upload + virus scan extra | `file-upload.md` |
| Cron-like scheduled task | `scheduled-task.md` |

Each recipe follows the same skeleton:

```md
# Recipe — <name>

## Problem
1–2 sentences.

## Solution
Code (entity / service / config / test).

## Why it works
Why this is the idiomatic Damba way.

## Variations
2–3 callouts for related scenarios.

## Related
Links to relevant subsystem README.
```

### 4.9 — Move `ANALYSIS.md` + `PLAN_*` to `docs/internal/`

**Moves:**
- `common/Damba/v2/ANALYSIS.md` → `common/Damba/v2/docs/internal/ANALYSIS.md`
- `common/Damba/v2/PLAN_9_OF_10.md` → `common/Damba/v2/docs/internal/PLAN_9_OF_10.md`
- `common/Damba/v2/docs/plan/PHASE_*.md` (already correct)

Add `common/Damba/v2/docs/README.md`:

```md
# Damba v2 docs

- [Quickstart](../README.md)
- Subsystems
  - [DAO](../dao/README.md)
  - [Service](../service/README.md)
  - [Route](../route/README.md)
  - [Policies](../policies/README.md)
  - [IO (sockets)](../IO/README.md)
  - [Queues](../service/QUEUES.md)
  - [Errors](../errors/README.md)
- [Recipes](./recipes/)
- Internal
  - [Framework analysis & rating](./internal/ANALYSIS.md)
  - [Plan to 9/10](./internal/PLAN_9_OF_10.md)
  - [Phase plans](./plan/)
```

### 4.10 — `docs:check` script

**File:** `common/Damba/v2/package.json`, `common/Damba/v2/scripts/docs-check.ts` (new).

```ts
// Scan exports of the framework; warn for any exported symbol not mentioned in any README.
import { Project } from 'ts-morph';
import * as fs from 'fs';
import * as path from 'path';
// ... walk exports of index.ts and verify each appears in at least one .md file under common/Damba/v2/
```

Add `"docs:check": "ts-node scripts/docs-check.ts"`. Wire into `npm run check`.

This is the durable mechanism that keeps Phase 4 from drifting.

### Acceptance — Session 4B

- [ ] `README.md` quickstart works as-written (a teammate could copy-paste and boot).
- [ ] `docs/recipes/` has at least 8 recipes.
- [ ] `docs/README.md` index links to every doc file.
- [ ] `npm run docs:check` reports 0 undocumented exports.
- [ ] `npm run check` includes `docs:check`.

---

## Cross-session acceptance — Phase 4 complete

- [ ] A new contributor cloning the repo can boot the Hello World from the README in ≤ 5 minutes.
- [ ] Every subsystem has a README under 500 lines that gets used (visible from the docs index).
- [ ] `docs:check` is green and runs in CI.
- [ ] Internal docs (`ANALYSIS.md`, plan files) live in `docs/internal/` and `docs/plan/`, off the root.

## Gotchas

- **Doc rot is real.** That's why 4.10 exists. Don't ship Phase 4 without `docs:check`.
- **Examples must compile.** Add a `docs:test` later (out of scope) that extracts ```ts blocks and runs them through `tsc --noEmit`.
- **`recipes/` should not duplicate subsystem docs.** Recipes are *cross-cutting worked examples*; subsystem docs are *reference material*.
- **Time budget is tight.** If session 1 runs over, drop `errors/README.md` (the content already exists in `CLAUDE.md`) and add it in a follow-up.

## Rollback plan

Docs are additive; rollback = `git revert`. No runtime risk.

## Definition of done

```
PHASE_4_DOCS.md tasks all checked.
docs/ folder layout matches the plan.
docs:check runs green.
Score: Documentation = 9.
```
