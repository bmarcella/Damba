# Phase 3 — Decompose `IAppConfig`

**Goal:** split the sprawling `config/IAppConfig.ts` into focused modules, add a `defineAppConfig()` helper, and make config readable by humans skimming the folder.

**Score impact:** DX **8 → 9**, perceived quality lift across the board.
**Time budget:** 1 session, ~2 h.
**Prerequisites:** Phase 1 complete (typed generics make composition clean).
**Branch:** `damba/phase-3-config`.

## Context — why the current shape hurts

`common/Damba/v2/config/IAppConfig.ts` is 130 lines holding:

- `SessionCookieConfig`, `SessionConfig`
- `JsonConfig`, `UrlEncodedConfig`
- `Database`, `DatabaseConfig`
- `IProcessHandler`
- `LaunchSocket`, `OnConnect`, `OnMessage`, `OnDisconnect`, `OnConnectError`, `OnErrorSocket`, `SocketConfig`
- `QueueConfig` (typed as `any`!)
- The mother of all interfaces, `IAppConfig`

A newcomer can't tell which knob controls which subsystem. The `call.*` object is a grab-bag of lifecycle hooks. Splitting buys clarity for zero behavioral cost.

## Pre-flight

- [ ] Phase 0 + 1 + 2 merged into `dev-v2`.
- [ ] `api/src/config/app.config.ts` opens — note every `AppConfig.*` field referenced.
- [ ] Grep `common/Damba/v2` for `IAppConfig` to map all consumers.

## Tasks

### 3.1 — Carve `config/` into focused files

**New layout:**

```
common/Damba/v2/config/
├── IAppConfig.ts          # the top-level interface (now just composes the parts)
├── CorsConfig.ts          # CORS shape
├── SessionConfig.ts       # session + cookie
├── BodyParserConfig.ts    # json + urlencoded
├── DocsConfig.ts          # api docs + extras docs UI/JSON
├── SocketConfig.ts        # already exists in spirit; isolate it
├── DatabaseConfig.ts      # Database<DS> + DatabaseConfig<DS>
├── LifecycleConfig.ts     # processes, ready, health, shutdown
├── HelperConfig.ts        # call.helper request-context injector
├── PathConfig.ts          # path.basic, path.docs, path.cicd
├── ConfigHelper.ts        # (already exists) keep
└── defineAppConfig.ts     # helper for users (new)
```

**Mechanical extraction.** No logic changes. Each new file:

```ts
// CorsConfig.ts
export interface CorsConfig {
  allowedOrigins: ReadonlyArray<string> | string[];
  corsOptions: {
    checkOrigin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void;
    credentials: boolean;
  };
}
```

```ts
// SessionConfig.ts
export interface SessionCookieConfig {
  httpOnly: boolean;
  sameSite: "lax" | "strict" | "none";
  secure: boolean;
  maxAge: number;
}
export interface SessionConfig {
  name: string;
  secret: string;
  resave: boolean;
  saveUninitialized: boolean;
  cookie: SessionCookieConfig;
}
```

Continue for each subsystem.

### 3.2 — `IAppConfig` composes the parts

**File:** `common/Damba/v2/config/IAppConfig.ts`.

**After:**
```ts
import type { CorsConfig } from "./CorsConfig";
import type { SessionConfig } from "./SessionConfig";
import type { JsonConfig, UrlEncodedConfig } from "./BodyParserConfig";
import type { PathConfig } from "./PathConfig";
import type { DocsConfig } from "./DocsConfig";
import type { SocketConfig } from "./SocketConfig";
import type { DatabaseConfig, Database } from "./DatabaseConfig";
import type { LifecycleConfig } from "./LifecycleConfig";
import type { HelperConfig } from "./HelperConfig";

export type { Database, DatabaseConfig } from "./DatabaseConfig";
export type { SocketConfig } from "./SocketConfig";

export interface IAppConfig<DS = unknown, S = unknown, IO = unknown> {
  appName: string;
  description?: string;
  version: number;
  port: string;
  logRoute: boolean;

  cors?: CorsConfig;
  json: JsonConfig;
  urlencoded: UrlEncodedConfig;
  session: SessionConfig;
  path: PathConfig;

  call: HelperConfig<DS> & LifecycleConfig & DocsConfig<DS>;

  authorization?: {
    strategy: string;
    check: (roles: string[]) => unknown;
    socketCheck: (roles?: string[]) => unknown;
  };

  databaseConfig?: DatabaseConfig<DS>;
  socket?: SocketConfig<S, IO>;
  queue?: QueueConfig;
  processes?: (...args: unknown[]) => IProcessHandler[];
}
```

Each grouping is now obvious. The intersection type `HelperConfig & LifecycleConfig & DocsConfig` on `call` is descriptive — readers see what `call` contains.

### 3.3 — `defineAppConfig()` helper

**File:** `common/Damba/v2/config/defineAppConfig.ts` (new).

```ts
import type { IAppConfig } from "./IAppConfig";

/**
 * Convenience helper for users. Provides full IDE autocompletion on the config object
 * without forcing the user to type the generic at the call site.
 *
 * Usage:
 *   export const AppConfig = defineAppConfig<DataSource>({ ... });
 */
export function defineAppConfig<DS = unknown>(
  config: IAppConfig<DS>,
): IAppConfig<DS> {
  return config;
}
```

### 3.4 — Adopt in `api/src/config/app.config.ts`

**Before:**
```ts
import { IAppConfig } from '@Damba/v2/config/IAppConfig';

export const AppConfig: IAppConfig<DataSource> = {
  appName: 'enumeria-api',
  // ...
};
```

**After:**
```ts
import { defineAppConfig } from '@Damba/v2/config/defineAppConfig';
import type { DataSource } from 'typeorm';

export const AppConfig = defineAppConfig<DataSource>({
  appName: 'enumeria-api',
  // ...
});
```

Same shape, better autocompletion.

### 3.5 — Re-exports + barrel

**File:** `common/Damba/v2/config/index.ts` (new or update).

```ts
export type { IAppConfig } from "./IAppConfig";
export type { CorsConfig } from "./CorsConfig";
export type { SessionConfig, SessionCookieConfig } from "./SessionConfig";
export type { JsonConfig, UrlEncodedConfig } from "./BodyParserConfig";
export type { PathConfig } from "./PathConfig";
export type { DocsConfig } from "./DocsConfig";
export type { SocketConfig } from "./SocketConfig";
export type { Database, DatabaseConfig } from "./DatabaseConfig";
export type { LifecycleConfig } from "./LifecycleConfig";
export type { HelperConfig } from "./HelperConfig";
export { defineAppConfig } from "./defineAppConfig";
```

Update the top-level `package.json` `exports` to add a `./config` subpath if not already there.

### 3.6 — Update the framework's internal imports

Across `common/Damba/v2/index.ts`, `route/`, `service/`, `IO/`:

```ts
// Before
import { IAppConfig } from "./config/IAppConfig";

// After
import type { IAppConfig } from "./config";
```

Smaller import surface; refactor-friendly.

## Acceptance criteria

- [ ] `config/` folder layout matches the diagram in 3.1.
- [ ] `IAppConfig.ts` is under 50 lines and re-exports nothing it doesn't compose.
- [ ] `defineAppConfig({ ... })` in `api/src/config/app.config.ts` gives full autocompletion (hover on a missing field shows the property name).
- [ ] `cd api && npm run dev` boots the server with zero changes to behavior.
- [ ] `cd common/Damba/v2 && npm run check` exits 0.
- [ ] `git diff --stat config/` shows the new files; no behavioral diffs in any other folder.

## Gotchas

- **Circular imports.** `LifecycleConfig` and `DocsConfig` both reference `IAppConfig` in callback shapes. Use `import type` and inline the parameter to avoid cycles.
- **`call: HelperConfig & LifecycleConfig & DocsConfig` ordering.** TypeScript merges intersection types, but property collisions silently win toward the last. Audit each `call.X` field: it must appear in exactly one of the parts.
- **`api/src/config/app.config.ts` lives in `api/`, not `common/`.** Keep behavioral diffs scoped to that file. Don't accidentally rewrite the helper logic.

## Rollback plan

```bash
git revert <phase-3-merge-sha>
# config/ collapses back to one file; no consumer change needed.
```

## Definition of done

```
PHASE_3_CONFIG.md tasks all checked.
api/src/config/app.config.ts uses defineAppConfig().
Score: DX = 9.
```
