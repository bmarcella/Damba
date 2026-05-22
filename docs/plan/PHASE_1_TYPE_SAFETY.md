# Phase 1 — Type Safety Overhaul

**Goal:** replace `any` defaults in the public API with real generics that flow from user code into the framework. Make IDE hover, autocomplete, and refactors actually work.

**Score impact:** Type safety **5 → 9**, DX **8 → 9**.
**Time budget:** 4 sessions, ~3 h each.
**Prerequisites:** Phase 0 complete.
**Branch:** `damba/phase-1-types`.

## Context — why `any` is the limiting factor

Search the framework for `= any`:

```
common/Damba/v2/index.ts                       :  IDambaParams<DS = any>, DambaApp<REQ=any, RES=any, NEXT=any, DS=any, IO=any>
common/Damba/v2/service/DEvent.ts              :  DEvent<REQ=any, RES=any, NEXT=any>
common/Damba/v2/service/DambaService.ts        :  Behavior<API=DambaApi, REQ=any, RES=any, NEXT=any>
common/Damba/v2/service/IServiceDamba.ts       :  ExtrasMap = Record<string, Record<string, (...args: any[]) => any>>
common/Damba/v2/dao/DambaDb.ts                 :  DambaTypeOrm<TDS> with shape-erasure once instantiated
common/Damba/v2/policies/index.ts              :  Policy = (e: DEvent) → ... (DEvent is any)
common/Damba/v2/IO/DambaIO.ts                  :  socket: S & {...; data: any; ...}
```

Every behavior the user writes flows through `DEvent`. If that's `any`, the user gets no help. **Type-safe DEvent is the highest-leverage fix in the framework.**

## Sessions overview

```
Session 1 (1A) — Request/Response surface         (DEvent, extras attached to req)
Session 2 (1B) — SPS typing                        (createService → typed api)
Session 3 (1C) — DAO + queue context              (DambaRepository, ALS)
Session 4 (1D) — Sockets + policies               (typed payloads, typed policy ctx)
```

---

## Session 1 — Request/Response surface (1A)

### 1A.1 — Real default generics for `DEvent`

**File:** `common/Damba/v2/service/DEvent.ts`.

**Before:**
```ts
export interface DEvent<REQ = any, RES = any, NEXT = any> {
  in: REQ;
  out: RES;
  go: NEXT;
}
```

**After:**
```ts
import type { Request, Response, NextFunction } from "express";

export interface DEvent<
  TReq extends Request = Request,
  TRes extends Response = Response,
  TNext extends NextFunction = NextFunction,
> {
  in: TReq;
  out: TRes;
  go: TNext;
}

/** Helper: DEvent with a typed body. */
export type DEventBody<TBody, TReq extends Request = Request> = DEvent<
  TReq & { body: TBody }
>;

/** Helper: DEvent with typed params. */
export type DEventParams<TParams, TReq extends Request = Request> = DEvent<
  TReq & { params: TParams }
>;
```

### 1A.2 — Typed `extras` on the request

**File:** `common/Damba/v2/service/IServiceDamba.ts`.

**Before:**
```ts
export type ExtrasMap = Record<string, Record<string, (...args: any[]) => any>>;
```

**After:**
```ts
export type ExtrasFn = (...args: unknown[]) => unknown;
export type ExtrasGroup = Record<string, ExtrasFn>;
export type ExtrasMap<TExtras extends Record<string, ExtrasGroup> = Record<string, ExtrasGroup>> =
  TExtras;
```

Then update the global declaration in `api/src/index.ts`:

```ts
declare global {
  namespace Express {
    interface Request {
      extras: ExtrasMap<MyExtras>; // user's own union
    }
  }
}
```

### 1A.3 — A canonical `http.ts` re-export

**File:** `common/Damba/v2/service/http.ts` (new).

```ts
export type { Request, Response, NextFunction } from "express";
export type { DEvent, DEventBody, DEventParams } from "./DEvent";
```

So users do `import type { DEvent } from '@Damba/v2/service/http'` and never have to know about Express.

### Acceptance — Session 1

- [ ] In `api/src/services/User/behaviors/index.ts`, hover on `e.in.body` shows the typed body (or `unknown`, never `any`).
- [ ] `e.in.params.id` is `string` after a Zod params validator.
- [ ] `npm run typecheck` exits 0 in `common/Damba/v2/` and `api/`.

---

## Session 2 — SPS typing (1B)

### 1B.1 — Carry `<TExtras>` through `IServiceProvider`

**File:** `common/Damba/v2/service/IServiceDamba.ts`.

**Before:**
```ts
export interface IServiceComplete<REQ, RES, NEXT> {
  service: IServicesMap<REQ, RES, NEXT>;
  middleware?: ((req: REQ, res: RES, next: NEXT) => any)[] | [];
  dbEntity?: new (...args: any[]) => any | any;
  events?: SocketEventHandlerChain<any, any>;
  rootExtras?: DExtrasHandler;
}
```

**After:**
```ts
export interface IServiceComplete<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
  TExtras extends ExtrasGroup = ExtrasGroup,
> {
  service: IServicesMap<REQ, RES, NEXT>;
  middleware?: ((req: REQ, res: RES, next: NEXT) => unknown)[];
  dbEntity?: new (...args: unknown[]) => unknown;
  events?: SocketEventHandlerChain;
  rootExtras?: TExtras;
}
```

### 1B.2 — `createService` returns a typed `api`

**File:** `common/Damba/v2/service/DambaService.ts`.

Add an `Extras` template parameter to the factory:

```ts
export function createService<
  TEntity extends new (...args: unknown[]) => unknown = new (...args: unknown[]) => unknown,
  TExtras extends ExtrasGroup = ExtrasGroup,
>(
  path: string,
  entity?: TEntity,
  config?: ServiceConfig,
  middleware?: Array<(req: Request, res: Response, next: NextFunction) => unknown>,
): DambaApi<TEntity, Request, Response, NextFunction, TExtras> { /* ... */ }
```

The crucial bit: `api.extras.<name>.<fn>` becomes typed.

### 1B.3 — `Damba.start` knows the full SPS shape

**File:** `common/Damba/v2/index.ts`.

```ts
export interface IDambaParams<
  DS,
  TModules extends ReadonlyArray<IModule<Request, Response, NextFunction>>,
> {
  modules: TModules;
  AppConfig: IAppConfig<DS>;
  // ...
}
```

Then `Damba.start<DS, typeof modules>(...)` infers the union of all SPSs.

### Acceptance — Session 2

- [ ] `api.extras.things.findById` shows the function signature on hover.
- [ ] A typo `api.extras.thing.findById` (singular) fails to compile.
- [ ] `Damba.start({ modules: [indexModule, AgentModule], ... })` infers a non-`any` type.

---

## Session 3 — DAO + queue context (1C)

### 1C.1 — Drop `<TDS = any>` defaults

**Files:** `common/Damba/v2/dao/DambaDb.ts`, `common/Damba/v2/dao/index.ts`.

```ts
// Before
export class DambaTypeOrm<TDS = any> { /* ... */ }

// After — DS is required, not optional
export class DambaTypeOrm<TDS> { /* ... */ }
```

This forces consumers to type their DataSource explicitly, which is what we want.

### 1C.2 — Type `QBGetOne` / `QBGetAll`

**File:** `common/Damba/v2/dao/DambaDb.ts`.

```ts
// Before
async QBGetOne<E>(T: EntityCtor<E>, name?: string, build?: any): Promise<E | null>

// After
async QBGetOne<E>(
  T: EntityCtor<E>,
  name?: string,
  build?: (qb: SelectQueryBuilder<E>) => SelectQueryBuilder<E>,
): Promise<E | null>
```

Same treatment for `QBGetAll`, `QBGetPage`.

### 1C.3 — Typed queue context

**File:** `common/Damba/v2/service/QueuesBull.ts`.

```ts
// Before
export type QueueContext = { keyPrefix?: string; correlationId?: string };
export function getKeyPrefix(fallback = "default"): string

// After
export type QueueContext<TTenant extends string = string> = {
  keyPrefix?: TTenant;
  correlationId?: string;
};

export function getKeyPrefix<TTenant extends string = string>(
  fallback: TTenant = "default" as TTenant,
): TTenant
```

### Acceptance — Session 3

- [ ] `dao/` and `service/QueuesBull.ts` contain **zero** `any` in exported signatures.
- [ ] `e.in.DRepository.QBGetOne(User, 'u', qb => qb.where(...))` autocompletes `.where`, `.leftJoin`, etc.
- [ ] `getKeyPrefix<'tenantA' | 'tenantB'>()` narrows the return type.

---

## Session 4 — Sockets + policies (1D)

### 1D.1 — `SocketEventHandler<TPayload>`

**File:** `common/Damba/v2/service/IServiceDamba.ts`, `common/Damba/v2/IO/DambaIO.ts`.

```ts
export type SocketEventHandler<TPayload = unknown, S = Socket, IO = Server> = {
  handler:
    | ((socket: S, payload: TPayload, callback?: AckCb, io?: IO) => void | Promise<void>)
    | Array<(socket: S, payload: TPayload, callback?: AckCb, io?: IO) => void | Promise<void>>;
  middleware?: SocketMiddleware<S, IO>[];
};

export type SocketEventHandlerChain<
  TEvents extends Record<string, unknown> = Record<string, unknown>,
> = {
  [K in keyof TEvents]: SocketEventHandler<TEvents[K]>;
};
```

User code:
```ts
type ChatEvents = { 'chat:send': { roomId: string; text: string } };
const events: SocketEventHandlerChain<ChatEvents> = {
  'chat:send': {
    handler: (socket, payload) => { /* payload is { roomId, text } */ },
  },
};
```

### 1D.2 — Typed policy context

**File:** `common/Damba/v2/policies/index.ts`.

```ts
export type Policy<TCtx = unknown> = (
  e: DEvent & { ctx?: TCtx },
) => void | PolicyResult | Promise<void | PolicyResult>;
```

### 1D.3 — Type test suite

**File:** `common/Damba/v2/__type_tests__/dx.test-d.ts` (new).

```ts
import { expectType, expectError } from 'tsd';
import { DEvent } from '../service/DEvent';
// ... fixtures that assert typed behavior at compile time
```

Add `npm run test:types` running `tsd` over `__type_tests__/`.

### Acceptance — Session 4

- [ ] Socket `payload` is typed per event name.
- [ ] Policy `e.ctx` is typed when a context type is supplied.
- [ ] `npm run test:types` runs in CI and exits 0.

---

## Cross-session acceptance — Phase 1 complete

- [ ] `grep -rn "= any" common/Damba/v2/{service,dao,policies,IO,config,route,errors}` returns **only** internal-only files (helpers, registries) — never exported signatures.
- [ ] `npm run typecheck` exits 0 with `--strict --noImplicitAny`.
- [ ] In `api/src/services/User/behaviors/index.ts`, deleting a return statement causes a real type error (not silent `any`).
- [ ] Renaming `findById → findOne` via VS Code's rename refactor propagates correctly into call sites.

## Gotchas

- **Don't tighten everything at once.** Per session, ship the change and verify `api/` still compiles. Use `// @ts-expect-error` only as a temporary marker, with a follow-up task to remove.
- **TypeORM types are heavy.** `SelectQueryBuilder<E>` import slows down IDE; keep `import type` strict.
- **`unknown` over `any`.** When a real type isn't available, prefer `unknown`. It's the safe escape hatch.
- **Generic propagation breaks if defaults are `any`.** Once `DEvent = any` is gone, dozens of `DEvent` references downstream lose their fallback. Plan to update them as we go.

## Rollback plan

Each session is one commit. If session N is broken, `git revert <sha>` and re-plan.

## Definition of done

```
PHASE_1_TYPE_SAFETY.md tasks all checked.
README + skill file updated to reflect typed DEvent.
Score: Type safety = 9, DX = 9.
```
