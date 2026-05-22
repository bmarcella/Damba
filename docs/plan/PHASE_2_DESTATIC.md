# Phase 2 — De-static the Framework

**Goal:** remove the static singletons (`Damba.instance`, `DambaRepository`, `ServiceRegistry`, `SocketRegistry`) so tests can isolate, multiple `DambaApp` instances can coexist, and HMR works.

**Score impact:** Testability **5 → 8**, Realtime **8 → 9**, Queues **8 → 9**, Database layer **8 → 9**.
**Time budget:** 3 sessions, ~3 h each.
**Prerequisites:** Phase 1 complete (typed generics make refactor safe).
**Branch:** `damba/phase-2-destatic`.

## Context — why statics hurt

The framework reaches for static singletons in places where instance state would be safer:

| Static | File | Problem |
|---|---|---|
| `Damba.instance` | `index.ts` | Second `Damba.start()` returns cached app silently. No way to test boot sequence twice. |
| `DambaRepository` | `dao/index.ts` | `DambaRepository.init(ds)` stores `ds` on a class-level cache. Two apps with two DataSources share state. |
| `ServiceRegistry._init()` | `service/ServiceRegistry.ts` | Re-running `Damba.start()` mutates global. |
| `SocketRegistry.init({ io })` | `IO/RegistrySocket.ts` | Same. |
| `DambaTypeOrm.instances` (Map) | `dao/DambaDb.ts` | Caches DataSources globally; key collisions across tests possible. |

**The fix is not "delete all statics."** It's: *make every static internal, accessed through an app instance the caller owns.* Public API stays the same for the common case; tests get an escape hatch.

## Sessions overview

```
Session 1 (2A) — Registries become per-app
Session 2 (2B) — DAO becomes per-app
Session 3 (2C) — Damba.shutdown + multi-instance test
```

---

## Session 1 — Registries per-app (2A)

### 2A.1 — Convert `ServiceRegistry` to a class

**File:** `common/Damba/v2/service/ServiceRegistry.ts`.

**Before:**
```ts
export class ServiceRegistry {
  private static services: ... = {};
  public static _init() { this.services = {}; }
  public static register(name: string, def: ...) { this.services[name] = def; }
  public static all() { return this.services; }
}
```

**After:**
```ts
export class ServiceRegistry {
  private services: ServiceMap = {};

  register(name: string, def: ServiceDef) {
    this.services[name] = def;
  }

  all() {
    return this.services;
  }

  /** @deprecated use a new instance instead */
  static globalInstance = new ServiceRegistry();
}

// Backwards-compat shim — emits a deprecation log when used
export const ServiceRegistryGlobal = {
  _init() {
    if (process.env.DAMBA_QUIET !== 'true') {
      console.warn('[damba] ServiceRegistry._init() is deprecated, use new ServiceRegistry()');
    }
    ServiceRegistry.globalInstance = new ServiceRegistry();
  },
  register: (name: string, def: ServiceDef) =>
    ServiceRegistry.globalInstance.register(name, def),
  all: () => ServiceRegistry.globalInstance.all(),
};
```

### 2A.2 — Thread the registry through `DambaRoute`

**File:** `common/Damba/v2/route/DambaRoute.ts`, `common/Damba/v2/index.ts`.

`DambaApp` constructor instantiates one registry and passes it down:

```ts
constructor(params: IDambaParams<DS>, database?: Database<DS>) {
  this.assertValid(params);
  this.registry = new ServiceRegistry();

  const { route, extras, doc, events } = this.DambaServices(
    params.modules, params.AppConfig, params, this.registry,
  );
  // ...
}
```

`DambaRoute` signature:
```ts
export const DambaRoute = <REQ, RES, NEXT, ROUTER>(
  { root, express }: any,
  modules: IModule<REQ, RES, NEXT>[],
  AppConfig: IAppConfig | undefined,
  registry: ServiceRegistry,           // ← new
) => { /* ... */ }
```

### 2A.3 — `SocketRegistry` becomes instance-based

**File:** `common/Damba/v2/IO/RegistrySocket.ts`.

Mirror the same pattern: class instance, no static state, owned by `DambaIOApp`.

### Acceptance — Session 2A

- [ ] `grep -n "static " common/Damba/v2/service/ServiceRegistry.ts common/Damba/v2/IO/RegistrySocket.ts` shows only the deprecated compat shim.
- [ ] `npm run typecheck` and `npm run dev` both pass.
- [ ] A unit test boots two `new DambaApp()` instances and confirms their `ServiceRegistry` instances are distinct.

---

## Session 2 — DAO per-app (2B)

### 2B.1 — `DambaRepository.init(ds)` returns a fresh instance

**File:** `common/Damba/v2/dao/index.ts`, `common/Damba/v2/dao/DambaRepository.ts`.

**Before** (likely):
```ts
export class DambaRepository<DS> {
  private static instance?: DambaRepository<any>;

  static init<DS>(ds: DS) {
    if (!this.instance) this.instance = new DambaRepository(ds);
    return this.instance;
  }
}
```

**After:**
```ts
export class DambaRepository<DS> {
  constructor(private readonly ds: DS) {}

  static init<DS>(ds: DS): DambaRepository<DS> {
    return new DambaRepository(ds);
  }

  /** @deprecated retained for legacy callers; pass through DambaApp instead */
  private static cache = new WeakMap<object, DambaRepository<any>>();

  static getOrInit<DS extends object>(ds: DS): DambaRepository<DS> {
    let r = this.cache.get(ds);
    if (!r) {
      r = new DambaRepository(ds);
      this.cache.set(ds, r);
    }
    return r;
  }
}
```

WeakMap keyed on the DataSource instance is the safest cache — no key collisions across tests.

### 2B.2 — `DambaTypeOrm.instances` keyed on the constructor, not stringified env

**File:** `common/Damba/v2/dao/DambaDb.ts`.

`DambaTypeOrm.get(DT, env, entities, { key })` already accepts a `key` option. Document it as the recommended override for tests:

```ts
const orm = DambaTypeOrm.get(DataSource, env, entities, { key: 'test-suite-A' });
```

Add a `DambaTypeOrm.reset(key?)` for test teardown:

```ts
static reset(key?: string): void {
  if (key) this.instances.delete(key);
  else this.instances.clear();
}
```

### 2B.3 — `DambaApp.repository` exposed publicly

**File:** `common/Damba/v2/index.ts`, `common/Damba/v2/config/IAppConfig.ts`.

```ts
export class DambaApp<...> {
  public readonly repository: DambaRepository<DS>;

  constructor(params, database) {
    // ...
    this.repository = DambaRepository.init(database.dataSource);
    // ...
  }
}
```

So tests + workers can grab a repo without going through globals:

```ts
const app = await Damba.start(params);
const repo = app.repository;
```

### Acceptance — Session 2B

- [ ] `DambaRepository.init(ds)` returns a fresh instance for each call (verified by `!==`).
- [ ] Two `DambaApp` instances with two DataSources hold distinct `app.repository` objects.
- [ ] All existing callers (`req.DRepository`, services in `api/`) keep working.

---

## Session 3 — Shutdown + multi-instance (2C)

### 2C.1 — `Damba.shutdown()` and `DambaApp.shutdown()`

**File:** `common/Damba/v2/index.ts`.

```ts
export class DambaApp<...> {
  async shutdown(opts?: { signal?: string; timeoutMs?: number }): Promise<void> {
    const timeout = opts?.timeoutMs ?? 10_000;
    const steps: Promise<unknown>[] = [];

    // 1. Stop accepting new connections
    if (this.server) {
      steps.push(new Promise<void>((resolve) => this.server.close(() => resolve())));
    }

    // 2. Close sockets
    if (this.dambaIo) steps.push(this.dambaIo.shutdown());

    // 3. Drain queues — caller can hook a custom drainer via AppConfig
    if (this.appConfig.call?.shutdown) {
      steps.push(Promise.resolve(this.appConfig.call.shutdown({ server: this.server })));
    }

    // 4. Close DB
    if (this.database?.orm) steps.push(this.database.orm.shutdown(opts?.signal));

    await Promise.race([
      Promise.all(steps),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Damba shutdown timed out')), timeout),
      ),
    ]);
  }
}

export default class Damba {
  static async shutdown(opts?: { signal?: string }): Promise<void> {
    if (!this.instance) return;
    await this.instance.shutdown(opts);
    this.instance = undefined;
  }
}
```

### 2C.2 — Allow direct `new DambaApp()` without the singleton

**File:** `common/Damba/v2/index.ts`.

Already possible since `DambaApp` is exported. Document it in the README and add a "for tests" example:

```ts
import { DambaApp } from '@Damba/v2';

const app = new DambaApp({ modules: [testModule], AppConfig, express });
// ... run tests
await app.shutdown();
```

### 2C.3 — Document the static `Damba.start()` as a convenience wrapper

**File:** `common/Damba/v2/README.md`.

Add a section: **"For production: use `Damba.start()`. For tests or multi-tenant in-process: use `new DambaApp()`."**

### 2C.4 — First integration test

**File:** `common/Damba/v2/__tests__/multi-instance.test.ts` (new).

```ts
import { describe, it, expect, afterEach } from 'vitest';
import express from 'express';
import { DambaApp } from '../index';
import request from 'supertest';

describe('multi-instance', () => {
  let appA: DambaApp; let appB: DambaApp;
  afterEach(async () => { await appA?.shutdown(); await appB?.shutdown(); });

  it('two apps boot independently', async () => {
    appA = new DambaApp({ /* config A */ });
    appB = new DambaApp({ /* config B */ });

    expect(appA).not.toBe(appB);

    const resA = await request(appA.app).get('/healthz');
    const resB = await request(appB.app).get('/healthz');

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
  });
});
```

Wire `vitest` if not already present:

```json
{
  "scripts": { "test": "vitest run", "test:watch": "vitest" },
  "devDependencies": { "vitest": "^1.x", "supertest": "^6.x", "@types/supertest": "^2.x" }
}
```

### Acceptance — Session 2C

- [ ] `npm run test` from `common/Damba/v2/` runs the multi-instance test in green.
- [ ] `Damba.shutdown()` closes the HTTP server, socket server, and DB within 10 s.
- [ ] Calling `Damba.start()` after `Damba.shutdown()` boots a fresh instance (no leftover state).

---

## Cross-session acceptance — Phase 2 complete

- [ ] All public exports from `common/Damba/v2/index.ts` either are class instances or factory functions — **no module-level mutable state**.
- [ ] `vitest` suite includes at least:
  - multi-instance boot
  - `Damba.shutdown()` releases the port
  - `ServiceRegistry` instances are isolated
  - `DambaRepository.init(ds)` returns distinct instances
- [ ] Existing api/services keep working (no regressions in `cd api && npm run dev`).

## Gotchas

- **AgentModule may rely on `Damba.getInstance()` somewhere.** Grep for it before landing 2C and adapt.
- **Workers package** imports `DambaRepository`. They need to receive the repo from a shared init function, not call `.init()` themselves.
- **HMR + workers:** the queue-context AsyncLocalStorage is process-global by design — that's fine; ALS works across reboots within the process.
- **Test framework choice:** vitest vs jest. The api/ uses jest already. Picking vitest for the framework lets it stay independent; if you'd rather unify on jest, swap the scripts.

## Rollback plan

Each session = one commit. `git revert` if a downstream consumer breaks. The compat shims in 2A keep old callers limping until they migrate.

## Definition of done

```
PHASE_2_DESTATIC.md tasks all checked.
README + skill file updated: "DambaApp can be instantiated directly; Damba.start() is sugar."
Score: Testability = 8, Realtime = 9, Queues = 9, Database layer = 9.
```
