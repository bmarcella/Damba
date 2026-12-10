# Services

The core building block of a Damba app. A **service** is a typed group of HTTP
routes and (optionally) Socket.io events around a single entity, plus the
helpers, extras, and middleware that wrap them.

Import path: `@Damba/v2/service/DambaService`

```ts
import { createDambaService, type DambaApi, type BehaviorOf } from "@Damba/v2";
```

---

## Mental model

```
Module (in your SPS index)
  └─ Service                       createDambaService({ service, behaviors, extras, events, queues })
      ├─ name + entity             "user", User
      ├─ middleware[]              service-level middleware chain
      ├─ ServiceConfig             id_name, crud_path, crud auto-gen flags
      ├─ behaviors                 "GET@/users/:id" → factory returning DEventHandler
      ├─ extras                    callable helpers exposed on req.extras
      ├─ events                    socket events bound to this service
      └─ queues                    BullMQ queues / event handlers (see QUEUES.md)
```

A service factory returns an `IServiceProvider` map — the framework wires it
into the Express router at boot.

---

## Quickstart

```ts
import { createDambaService, type BehaviorOf, type DambaApi } from "@Damba/v2";
import { User } from "@Database/entities/User";

const getUser: BehaviorOf = (api?: DambaApi) => async (e) => {
  const user = await api!.DFindOneById();
  if (!user) return e.out.status(404).json({ error: "not found" });
  return e.out.json(user);
};

export default createDambaService({
  service: { name: "user", entity: User },
  behaviors: {
    "GET@/users/:id": { method: "GET", behavior: getUser },
  },
});
```

That's the whole flow: declare the route key + behavior factory, the framework
attaches it, the entity's CRUD is auto-mounted (unless disabled), and the
service shows up in API docs.

---

## `createDambaService(params)`

```ts
createDambaService<T, REQ = Request, RES = Response, NEXT = NextFunction, SK = any>(
  params: ServiceBuilderParams<T, REQ, RES, NEXT>,
): IServiceProvider<REQ, RES, NEXT>
```

`params.service` (required):

| Field | Type | Purpose |
|---|---|---|
| `name` | `string` | Service key — used as `simple_service_name` in extras + docs |
| `entity?` | entity class | TypeORM entity for CRUD auto-gen + `api.D*` helpers |
| `config?` | `ServiceConfig` | CRUD flags + `id_name` + `crud_path` (default `/damba`) |
| `middlewares?` | `DEventHandler[]` | Service-level middleware (runs before every route) |
| `redis?` | `Redis` | Shared Redis connection (required if `queues` used) |
| `Queue?` / `QueueEvents?` | BullMQ ctors | Required if `queues` block is provided |
| `queuePrefix?` | `boolean` | Prefix queue names with `simple_service_name` |
| `redisConnectionFactory?` | `() => Redis` | Factory for `QueueEvents` dedicated connections |

`params.behaviors` — route key → `{ method, behavior, extras?, middlewares?, config? }`.
See [Behaviors](#behaviors).

`params.extras` — root extras factory. See [Extras](#extras).

`params.events` — Socket.io event handlers. See `io/README.md`.

`params.queues` — BullMQ queue handlers. See `service/QUEUES.md`.

### Lifecycle

```
1. createBehaviors() builds the api object (DSave / DFind* / DGet / etc.)
2. behaviors are registered: each "VERB@/path" entry calls api.DGet / DPost / …
3. CRUD auto-gen runs if config.crud.* is active and entity is provided
4. events are attached via api.on(...)
5. queues are wired (Queue + QueueEvents per shard)
6. extras factories are evaluated and attached to the IServiceProvider
7. ServiceRegistry records the service name
```

You never call `api.done()` yourself — `createDambaService` does it.

---

## Behaviors

A behavior is a **factory**: `(api?: DambaApi) => DEventHandler` (or
`DEventHandler[]`). The framework calls the factory once with the bound
`api`, then mounts the returned handler.

```ts
import type { BehaviorOf, DambaApi } from "@Damba/v2";

export const createUser: BehaviorOf = (api?: DambaApi) => async (e) => {
  const body = e.in.body;
  const saved = await api!.DSave(body);
  return e.out.status(201).json(saved);
};
```

### `DEvent` shape

```ts
type DEvent<TReq = Request, TRes = Response, TNext = NextFunction> = {
  in: TReq;     // augmented Express.Request — body, params, query, payload, DRepository, …
  out: TRes;    // Express.Response
  go: TNext;    // NextFunction — call to chain
};
```

### Throwing vs returning

- **Throw** any `DambaError` subclass (`NotFoundError`, `ValidationError`, etc.)
  — the framework's central error handler turns it into a typed JSON response.
- **Return** an Express response (`e.out.json(...)`, `e.out.status(...).send(...)`).
- **Return `undefined`** — fine, but make sure you called `e.out.*` first, or
  the request hangs.

```ts
import { NotFoundError, ForbiddenError } from "@Damba/v2/errors";

export const getOne: BehaviorOf = (api?: DambaApi) => async (e) => {
  const item = await api!.DFindOneById();
  if (!item) throw new NotFoundError("Item not found");
  if (!item.isPublic) throw new ForbiddenError("Access denied");
  return e.out.json(item);
};
```

### Multiple handlers per route

Behaviors can be an array — they run in order, like a mini-pipeline. Use this
for cross-cutting steps (audit logging, rate counting) without standalone
middleware.

```ts
const audit: DEventHandlerOf = async (e) => {
  console.log("[audit]", e.in.method, e.in.path);
};

"POST@/users": {
  method: "POST",
  behavior: (api?: DambaApi) => [audit, createUser(api)],
}
```

---

## The `api` object

`createBehaviors` returns this object — services receive it in every behavior
factory. Methods are bound to the current request via `DambaContext` (AsyncLocalStorage),
so they only work inside an active request.

### Request data

| Method | Returns |
|---|---|
| `api.body()` | `req.body` |
| `api.params()` | `req.params` |
| `api.query()` | `req.query` |
| `api.data()` | `req.data` (mutable per-request scratch) |
| `api.setData(obj)` | Merge into `req.data` |

### Repository helpers (require `entity`)

| Method | Behavior |
|---|---|
| `api.DSave(obj)` | `DRepository.DSave(Entity, obj)` |
| `api.DFindOne(where)` | `DRepository.DGet(Entity, where, false)` |
| `api.DFindAll(where)` | `DRepository.DGet(Entity, where, true)` |
| `api.DFindOneById()` | Lookup by `config.id_name` from `req.params` / `req.body` |
| `api.QueryBuilder(named?)` | Raw TypeORM `SelectQueryBuilder` |
| `api.DRepository()` | The full `DambaRepository` — use for advanced queries |

### Environment

`api.env: DambaEnv` — typed env-var reader. See [env section](#environment-variables).

### Route registration (typically called internally)

`api.DGet`, `api.DPost`, `api.DPut`, `api.DPatch`, `api.DDelete` — but you
usually don't call them directly; the `behaviors` map does.

### Socket events

`api.on(name, handler, middleware?)` — register a Socket.io event handler.
See `io/README.md`.

### Queues

`api.queue(name)` / `api.enqueue(baseName, data, jobName?, opts?)` — see
`service/QUEUES.md`.

---

## Environment variables

`api.env` exposes a typed reader so behaviors never reach into `process.env`
directly. Loads `.env` automatically — no consumer-side `dotenv` setup.

```ts
const sendEmail: BehaviorOf = (api?: DambaApi) => async (e) => {
  const smtpUser = api!.env.must("SMTP_USER");           // throws if missing
  const smtpPort = api!.env.int("SMTP_PORT", 587);       // typed number, fallback 587
  const debug    = api!.env.bool("DEBUG");                // false default
  const region   = api!.env.getOr("AWS_REGION", "us-east-1");
  const optional = api!.env.get("LEGACY_KEY");            // string | undefined
  // ...
};
```

`DambaEnv` API:

| Method | Signature | Behavior |
|---|---|---|
| `get` | `(key) => string \| undefined` | Plain read |
| `getOr` | `(key, fallback) => string` | Always returns a string |
| `must` | `(key, fallback?) => string` | Throws on empty (use for required secrets) |
| `bool` | `(key, fallback?) => boolean` | `"true"`/`"1"`/`"yes"` → true |
| `int` | `(key, fallback?) => number` | Parsed int, `NaN` if no fallback |
| `all` | `() => Readonly<Record<…>>` | Snapshot of `process.env` |

---

## Extras

Extras are **callable helpers** attached to `req.extras.<service>.<fn>` and
mirrored on `api.extras.<service>.<fn>`. Think of them as service-scoped utility
functions that other behaviors (in any service) can call.

### Defining

```ts
import type { Extras, DambaApi } from "@Damba/v2";

export const userExtras: Extras = (api?: DambaApi) => ({
  findByEmail: async (email: string) => {
    return api!.DFindOne({ where: { email } });
  },
  toPublicDto: (user: User) => ({
    id: user.id,
    name: user.name,
  }),
});

export default createDambaService({
  service: { name: "user", entity: User },
  extras: userExtras,
  behaviors: { /* ... */ },
});
```

### Using

From any other behavior in the app:

```ts
const sendInvite: BehaviorOf = (api?: DambaApi) => async (e) => {
  const recipient = await e.in.extras.user.findByEmail(e.in.body.email);
  if (!recipient) throw new NotFoundError("recipient unknown");
  // ...
};
```

The mirror on `api.extras.user.findByEmail` works too, but reading off `req.extras`
is the common path because the helper closure already binds the active request.

### Per-route extras (advanced)

A single route can also expose its own extras (less common — used when one
specific route exports a helper that other code calls):

```ts
"POST@/users/:id/invite": {
  method: "POST",
  behavior: inviteUser,
  extras: (api) => ({
    rerunInvite: (id: string) => api!.DFindOne({ where: { id } }),
  }),
},
```

### Extras-of-extras pattern

Extras are evaluated AFTER all services register, so it's safe for one
service's extras to call another's. This is how cross-service helpers compose
without circular imports.

```ts
export const orderExtras: Extras = (api) => ({
  notifyOwner: async (orderId: string) => {
    // call into the user service's extras
    const order = await api!.DFindOne({ where: { id: orderId } });
    const owner = await api!.DRepository().DGet(User, { where: { id: order.userId } });
    // pretend req is available via context; in practice use DambaContext
  },
});
```

---

## `ServiceConfig` and CRUD auto-gen

```ts
type ServiceConfig<REQ, RES, NEXT> = {
  id_name: string;        // default "id"
  crud_path: string;      // default "/damba" — auto-routes mount under this
  crud?: {
    all?:    CrudHandler;  // GET    <crud_path>/all
    get?:    CrudHandler;  // GET    <crud_path>/get/:id  (+ /get/:id/:relation)
    post?:   CrudHandler;  // POST   <crud_path>/post
    patch?:  CrudHandler;  // PATCH  <crud_path>/patch/:id
    put?:    CrudHandler;  // PUT    <crud_path>/put/:id
    delete?: CrudHandler;  // DELETE <crud_path>/delete/:id
  };
};

type CrudHandler = {
  path?: string;
  active: boolean;
  before: CrudActions[];   // mutate predicate / payload pre-DB
  after: CrudActions[];    // transform response post-DB
  middlewares?: DEventHandler[];
};
```

CRUD auto-gen is opt-in: each action is gated by `active`. The `before` /
`after` hooks let you inject behavior into the auto-generated route without
overriding the whole thing.

```ts
config: {
  id_name: "id",
  crud_path: "/v1",
  crud: {
    get: {
      path: "/get",
      active: true,
      before: [
        async (e) => ({ predicate: { where: { id: e.in.params.id, tenantId: e.in.payload.tenantId } } }),
      ],
      after: [
        async (e, entity) => ({ ...entity, links: { self: `/v1/get/${entity.id}` } }),
      ],
    },
    post: { active: true, before: [], after: [] },
    delete: { active: false, before: [], after: [] }, // disable hard delete
  },
},
```

### Why the `D` prefix?

The `D` on `DSave`, `DGet1`, `DGetAll`, `DRepository`, `DEvent`, etc. is a
**namespace marker for symbols that would otherwise collide with TypeORM or
Express**. The convention is intentionally narrow:

| Symbol | Has `D`? | Reason |
|---|---|---|
| `DEvent` | yes | Disambiguates from the DOM/Express `Event` types |
| `DSave`, `DGet1`, `DGetAll`, `DUpdate`, `DDelete` | yes | Marks Damba-wrapped TypeORM ops vs. raw `repo.save` / `repo.find` |
| `DRepository` | yes | Shadows TypeORM's `Repository` type |
| `DRequest`, `DResponse`, `DNext` | yes | Disambiguates from Express's `Request` / `Response` / `NextFunction` |
| `NotFoundError`, `ValidationError`, etc. | no | No naming collision with framework primitives |
| `Behavior`, `Extras`, `Policy`, `CorsConfig`, `SessionConfig` | no | Domain-specific terms with no shadowing risk |
| `mustEnv`, `parseBoolean`, `defineAppConfig` | no | Free utilities, not part of a typed contract |

If you're adding a new public symbol: prefix only when leaving it un-prefixed
would shadow an Express, TypeORM, or DOM type. Don't sprinkle `D` on
everything for "consistency" — the noise hurts more than it helps.

Auto-generated CRUD routes are **disabled by default** because they carry no
authentication of their own. `DefaultDCrudValues` (exported from
`service/ServiceConfig`) has every action turned off; `EnabledDCrudValues`
turns every action on with empty hooks. Enable only what you need and protect
each action with `middlewares`:

```ts
import { EnabledDCrudValues } from "damba-v2/service/ServiceConfig";

config: {
  id_name: "id",
  crud_path: "/users",
  crud: {
    ...EnabledDCrudValues,
    all: { ...EnabledDCrudValues.all, middlewares: [requireAuth] },
    get: { ...EnabledDCrudValues.get, middlewares: [requireAuth] },
    post: { ...EnabledDCrudValues.post, active: false }, // keep off
  },
},
```

---

## Behavior configuration (`IDActionConfig`)

Each route's `config` field accepts:

```ts
type IDActionConfig = {
  timeout?: { in?: number; out?: number };  // ms — placeholder; not yet enforced
  description?: string;                      // shows up in API docs
  validators?: {
    params?: ZodSchema;
    query?:  ZodSchema;
    body?:   ZodSchema;
    response?: { statusCode: number; schema: ZodSchema };
  };
};
```

See `route/README.md` for the validator wiring and how schemas turn into 400
responses on bad input.

---

## Middleware chain

Two layers, both Damba-style `(e: DEvent) => any`:

1. **Service-level** — `params.service.middlewares` — runs before every route
   in this service.
2. **Route-level** — `behaviors["VERB@/path"].middlewares` — runs after the
   service chain, before the behavior.

Throwing or sending a response from a middleware short-circuits the request.

```ts
const requireOrg: DEventHandlerOf = async (e) => {
  if (!e.in.payload?.orgId) throw new ForbiddenError("org context required");
};

createDambaService({
  service: { name: "billing", entity: Invoice, middlewares: [requireOrg] },
  behaviors: {
    "POST@/charge": {
      method: "POST",
      behavior: chargeCard,
      middlewares: [rateLimit("charge")],   // adds on top of requireOrg
    },
  },
});
```

---

## Common pitfalls

- **Calling `api.D*` helpers outside an active request.** They depend on
  `DambaContext` (AsyncLocalStorage). Calling them from a top-level
  initializer throws *"DambaContext not available"*.
- **Forgetting `entity` when you use `api.DSave` / `DFind*`.** Those helpers
  throw *"Entity class not provided to createBehaviors"* — pass `entity` in
  `service`.
- **Behaviors that don't `await` their async work.** The framework attaches a
  `.catch(next)` to the returned promise, but only if the behavior returns it.
- **Returning `undefined` without sending a response.** The request hangs
  until the (unimplemented) timeout fires.
- **Mutating `e.in.body`.** Don't. Pass a derived object to `DSave` /
  validators instead.
- **Side-effect imports that read env vars at module load.** Safe — the
  framework loads `.env` as soon as `ConfigHelper` or `env.ts` is imported,
  which any env-reading helper transitively triggers.

---

## See also

- `dao/README.md` — `DambaRepository` API reference
- `route/README.md` — route key syntax + validators + timeouts
- `policies/README.md` — `applyPolicies` / `policyMiddleware` composition
- `io/README.md` — Socket.io events alongside services
- `service/QUEUES.md` — BullMQ wiring for background jobs
- `errors/` source — `DambaError`, `NotFoundError`, etc.
