# Phase 0 — Stabilize

**Goal:** lock in a clean build/dev story so we stop fighting the toolchain while we refactor the framework.

**Score impact:** Packaging **6 → 8**.
**Time budget:** 1 session (~2 h).
**Prerequisites:** none.
**Branch:** `damba/phase-0-stabilize`.

## Context — why this matters first

Today the monorepo runs into a real duality bug: `import Damba from '@Damba/v2'` resolves through `package.json` to `dist/`, but `import { IAppConfig } from '@Damba/v2/config/IAppConfig'` resolves through the path alias to **source**. Same type declared twice with private fields → "have separate declarations of a private property '_dsPromise'". We patched it by pointing `main`/`types` at `./index.ts`, but that breaks publishing.

The right fix is **export conditions**: a `dev` (or `source`) condition for monorepo consumers, a default condition for published consumers. Once that's in place, every later phase is safe to land.

## Pre-flight checklist

- [ ] `git status` is clean.
- [ ] `cd api && npm run dev` currently runs (with the temporary `main: "./index.ts"` hack).
- [ ] Note the current SHA: `git rev-parse HEAD`.

## Tasks

### 0.1 — Add `dev` export condition for monorepo consumers

**Files:** `common/Damba/v2/package.json`, `api/tsconfig.json`.

**Before** (current temporary state):
```json
{
  "main": "./index.ts",
  "types": "./index.ts"
}
```

**After**:
```json
{
  "main": "./dist/index.cjs",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "source": "./index.ts",
      "types": "./dist/index.d.ts",
      "import": "./dist/index.mjs",
      "require": "./dist/index.cjs"
    },
    "./dao": {
      "source": "./dao/index.ts",
      "types": "./dist/dao/index.d.ts",
      "import": "./dist/dao/index.mjs",
      "require": "./dist/dao/index.cjs"
    },
    "./errors": {
      "source": "./errors/index.ts",
      "types": "./dist/errors/index.d.ts",
      "import": "./dist/errors/index.mjs",
      "require": "./dist/errors/index.cjs"
    },
    "./*": {
      "source": "./*.ts",
      "types": "./dist/*.d.ts",
      "import": "./dist/*.mjs",
      "require": "./dist/*.cjs"
    },
    "./package.json": "./package.json"
  }
}
```

In `api/tsconfig.json` ensure:
```json
{
  "compilerOptions": {
    "moduleResolution": "NodeNext",
    "customConditions": ["source"]
  }
}
```

That `customConditions: ["source"]` tells TS to prefer the `source` export — so subpath and bare imports both resolve to `.ts` in the monorepo. Published consumers don't pass `--conditions=source`, so they get `dist/`.

### 0.2 — Drop the path-alias workaround for `@Damba/*`

**File:** `api/tsconfig.json`.

The path alias `"@Damba/*": ["../common/Damba/*"]` should keep working, but it's redundant once `customConditions` is set — package resolution handles subpaths. Keep the alias for now (it stabilizes IDE behavior in WebStorm/older TS plugins) but stop relying on it.

### 0.3 — `.gitignore` the `dist/` folder

**File:** `common/Damba/v2/.gitignore`.

```gitignore
dist/
*.tsbuildinfo
node_modules/
.DS_Store
```

Then:
```bash
git rm -r --cached common/Damba/v2/dist 2>/dev/null || true
```

### 0.4 — Rebuild script + verification

**File:** `common/Damba/v2/package.json` scripts.

```json
{
  "scripts": {
    "build": "tsup",
    "build:types": "tsc -p tsconfig.json --emitDeclarationOnly",
    "clean": "rimraf dist",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "check": "npm run typecheck && npm run format:check",
    "rebuild": "npm run clean && npm run build"
  }
}
```

### 0.5 — Verify the matrix

Run these in order from `common/Damba/v2/`:

1. `npm run clean` — remove dist.
2. `cd ../../../api && npm run dev` — should still start (resolves via `source` condition).
3. `cd ../common/Damba/v2 && npm run build` — should produce `dist/`.
4. `cd ../../../api && npm run dev` — still starts (now resolves via `source` first, but `dist` is available).
5. `cd ../common/Damba/v2 && npm run typecheck` — exits 0.

## Acceptance criteria

- [ ] Fresh clone → `npm install` → `cd api && npm run dev` boots the server. No manual `dist/` cleanup.
- [ ] `common/Damba/v2/dist/` is gitignored and not in the index.
- [ ] `npm run check` from `common/Damba/v2/` exits 0.
- [ ] Publishing dry-run works: `cd common/Damba/v2 && npm pack --dry-run` shows `dist/`, `README.md`, `LICENSE`.

## Gotchas

- **Old TypeScript (< 5.4):** `customConditions` requires TS 5.4+. Check `api/package.json`. If older, upgrade is in scope for this phase.
- **ts-node + custom conditions:** ts-node passes through TS module resolution, so `customConditions` works. But verify with the matrix in 0.5.
- **VS Code:** may need to reload the TS server (`Cmd/Ctrl+Shift+P → TypeScript: Restart TS Server`) after the change.
- **Workers package:** `workers/tsconfig.json` likely needs the same `customConditions` treatment.

## Rollback plan

```bash
git checkout common/Damba/v2/package.json api/tsconfig.json common/Damba/v2/.gitignore
# If dist/ was deleted accidentally:
cd common/Damba/v2 && npm run build
```

## Definition of done

```
git log --oneline | head -5
# → damba(phase-0): dist gitignored + check script
# → damba(phase-0): rebuild matrix verified
# → damba(phase-0): tsconfig customConditions=source
# → damba(phase-0): package.json source export condition
```

Merge to `dev-v2`, tag commit, update `PLAN_9_OF_10.md` checkbox.
