# Phase 5 — Cleanup & Polish

**Goal:** finish the framework with cosmetic and structural polish that signals "production-quality" to anyone reading the code.

**Score impact:** perceived quality lift; closes the gap on small papercuts that erode confidence.
**Time budget:** 1 session, ~2 h.
**Prerequisites:** Phases 0–4 complete and merged.
**Branch:** `damba/phase-5-cleanup`.

## Context — why save this for last

Folder renames + style sweeps create merge conflicts. Doing this **after** the refactor-heavy phases keeps churn off the diff. The work itself is mechanical; the value is everything finally feeling intentional.

## Pre-flight

- [ ] `git status` clean on `dev-v2`.
- [ ] No open PRs touching `common/Damba/v2/`.
- [ ] Heads-up to anyone with branches off `dev-v2` — folder renames are coming.

## Tasks

### 5.1 — Decide and apply folder casing

**Current state** (inconsistent):
```
common/Damba/v2/
├── auth/          (lowercase)
├── config/        (lowercase)
├── dao/           (lowercase)
├── Entity/        (PascalCase)
├── errors/        (lowercase)
├── Extras/        (PascalCase)
├── helper/        (lowercase)
├── IO/            (UPPERCASE)
├── mail/          (lowercase)
├── model/         (lowercase)
├── nats/          (lowercase)
├── policies/      (lowercase)
├── Redis/         (PascalCase, empty)
├── Registry/      (PascalCase)
├── route/         (lowercase)
├── security/      (lowercase, empty)
├── service/       (lowercase)
└── Ui/            (PascalCase)
```

**Decision:** **lowercase kebab-case** for all folders. Standard for npm packages and what most TS projects use.

Map:
```
Entity     → entity
Extras     → extras
IO         → io
Redis      → redis        (if kept)
Registry   → registry
Ui         → ui
```

Use `git mv` to preserve history:
```bash
git mv common/Damba/v2/Entity   common/Damba/v2/entity
git mv common/Damba/v2/Extras   common/Damba/v2/extras
git mv common/Damba/v2/IO       common/Damba/v2/io
git mv common/Damba/v2/Registry common/Damba/v2/registry
git mv common/Damba/v2/Ui       common/Damba/v2/ui
```

**Heads up on Windows:** Git on case-insensitive filesystems can mis-stage rename-only changes. Two-step rename:
```bash
git mv common/Damba/v2/IO common/Damba/v2/_io
git mv common/Damba/v2/_io common/Damba/v2/io
```

### 5.2 — Update all import paths

Every consumer (framework internal + `api/` + `workers/`) needs to update:

```ts
// Before
import { DambaIO } from "./IO/DambaIO";
import { extrasToJSON } from "@Damba/v2/Extras";
import createWelcomeHandler from "@Damba/v2/Ui";

// After
import { DambaIO } from "./io/DambaIO";
import { extrasToJSON } from "@Damba/v2/extras";
import createWelcomeHandler from "@Damba/v2/ui";
```

Mechanical sweep with Grep + Edit. Run `npm run typecheck` after.

Update `package.json` `exports` to reflect new paths.

### 5.3 — Remove or fill empty folders

```bash
ls common/Damba/v2/Redis      # empty
ls common/Damba/v2/security   # empty
```

**Decision:**
- `Redis/`: delete. The framework consumes a Redis connection via `RedisConnectionFactory` from `service/QueuesBull`. Nothing else.
- `security/`: delete unless it's a planned home for auth helpers; in that case, move `auth/DambaGoogleAuth.ts` and friends here. **Default: delete.**

```bash
rmdir common/Damba/v2/Redis common/Damba/v2/security
```

### 5.4 — `D`-prefix consistency audit

**Current state:**
- DAO methods are `D`-prefixed: `DSave`, `DGet1`, `DUpdate`.
- Errors are not: `NotFoundError`, `BadRequestError`.
- Events are: `DEvent`.
- Service factory is: `createService`.

**Decision:** the `D`-prefix is a **public-API namespace marker for runtime collisions** with TypeORM/Express. Where there's no collision, drop it. Where there is, keep it.

| Symbol | Keep `D`? | Why |
|---|---|---|
| `DEvent` | yes | shadows Express's Event |
| `DSave`, `DGet1`, `DUpdate` | yes | clear visual marker for Damba-wrapped TypeORM ops |
| `DCheckIfExist` (middleware) | yes | matches other middlewares |
| `DRepository` | yes | shadows TypeORM's Repository |
| (none currently without prefix) | n/a | |

**Outcome:** no renames; document the convention in `service/README.md` so future contributors don't drift.

### 5.5 — Kill dead exports in `index.ts`

**File:** `common/Damba/v2/index.ts`.

For every named export, verify at least one consumer uses it (`Grep` across the monorepo). If not, mark with `/** @internal */` or remove.

Likely candidates to inspect:
- `DambaApp` (used by `Damba.start`; keep, but ensure exported)
- helpers like `SocketRegistry` (should be on the app instance after Phase 2; remove from public exports)

### 5.6 — Run formatters

```bash
cd common/Damba/v2
npm run format        # prettier --write
npx eslint --fix .
npm run check         # final verify
```

Commit the format pass separately for a clean diff.

### 5.7 — Verify versions + dependencies

**File:** `common/Damba/v2/package.json`.

- [ ] Bump `version` to `2.0.0` (or chosen next major).
- [ ] Move dev-only deps to `devDependencies` (tsd, vitest, supertest if added).
- [ ] Pin TypeScript range that supports `customConditions` (≥ 5.4).
- [ ] Audit peerDeps if the framework should declare `typeorm`, `express`, `bullmq`, `socket.io` as peers (probably yes for the published package, so consumers control versions).

### 5.8 — Tag + changelog

**File:** `common/Damba/v2/CHANGELOG.md` (new).

```md
# Changelog

## 2.0.0 — <date>

### Breaking
- Folder casing standardized to lowercase. Update imports: `IO → io`, `Extras → extras`, `Ui → ui`, `Entity → entity`, `Registry → registry`.
- `DEvent`, `DambaTypeOrm`, and other generics no longer default to `any`. Consumers must specify type parameters or rely on inference.
- Removed empty `Redis/` and `security/` directories.

### Added
- `customConditions` exports for monorepo-friendly resolution.
- `Damba.shutdown()` and `DambaApp.shutdown()`.
- `defineAppConfig()` helper.
- `docs/` folder with subsystem READMEs and recipes.
- `vitest` test suite.

### Changed
- `IAppConfig` split into focused config modules.
- `ServiceRegistry`, `SocketRegistry`, `DambaRepository` are now per-app instances; statics remain as deprecated compat shims.

### Fixed
- Source/dist type duality bug.

### Internal
- See `docs/internal/PLAN_9_OF_10.md` for the multi-phase upgrade plan.
```

Tag:
```bash
git tag damba-v2.0.0
```

## Acceptance criteria

- [ ] All folders under `common/Damba/v2/` use lowercase casing.
- [ ] No empty folders.
- [ ] `npm run check` passes: typecheck + lint + format + docs:check + test.
- [ ] `CHANGELOG.md` exists and accurately reflects breaking changes.
- [ ] `git log --grep "phase-5"` shows ≤ 5 commits (rename, dead-code, format, version, changelog).

## Gotchas

- **Folder renames + open branches = pain.** Communicate before landing.
- **Case-only renames on Windows.** Use the two-step rename pattern in 5.1.
- **`exports` field paths.** Every entry in `package.json` `exports` must reflect new lowercase paths or builds break.
- **VS Code TS server cache.** Reload after renames or hover info will be stale.
- **`api/` and `workers/` import sweep.** Don't ship Phase 5 without grepping `IO/`, `Extras/`, `Ui/`, `Entity/`, `Registry/` across the entire repo and updating every hit.

## Rollback plan

Each task = one commit. If a downstream consumer breaks, `git revert` the specific commit (rename, dead-code, etc.). The version bump + changelog go last so they're easy to revert independently.

## Definition of done

```
PHASE_5_CLEANUP.md tasks all checked.
Tag damba-v2.0.0 in place.
Score recap (from earlier phases):
  Concept & coherence   9
  Developer experience  9
  Type safety           9
  Multi-tenancy         9
  Error handling        9
  Realtime              9
  Queues                9
  Database layer        9
  Testability           8
  Documentation         9
  Packaging             8
Weighted: ~9.0/10. ✓
```
