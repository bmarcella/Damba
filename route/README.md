# Routes

Damba routes are declared as a flat map of **route keys → behavior config**.
The router resolves the key, attaches validators / middleware / timeouts, and
mounts the handler under the service's path.

Import path: handled internally — you almost never call `DambaRoute` directly.
You declare routes through `createDambaService`'s `behaviors` block.

```ts
behaviors: {
  "GET@/users/:id":    { method: "GET",    behavior: getUser },
  "POST@/users":       { method: "POST",   behavior: createUser, config: { /* … */ } },
  "DELETE@/users/:id": { method: "DELETE", behavior: deleteUser },
}
```

---

## Route key syntax

```
<HTTP_VERB>@<path>
```

- `<HTTP_VERB>` — `GET`, `POST`, `PUT`, `PATCH`, `DELETE`. Case-sensitive in
  the map, normalized internally via `toHttpEnum`.
- `<path>` — Express path string. Leading slash is added if missing; `users/:id`
  and `/users/:id` resolve identically (`normalizePath` in `IRoute.ts:3`).

### Why a string key instead of a method?

- **Greppable.** `"POST@/users"` finds every place that registers that route.
- **No hidden magic.** No proxy objects, no chained DSLs — what you see is the
  route.
- **Diffable.** A code review sees route additions as one-line entries instead
  of buried method calls.

### Final mount path

```
<AppConfig.path.basic> + <service mount> + <route path>
```

If `AppConfig.path.basic = "/api"` and the service is mounted at `/users` (the
key in your SPS map), `"GET@/:id"` becomes `GET /api/users/:id`.

---

## The behavior config block

```ts
{
  method: Http;              // mirror of the verb in the key — kept for runtime safety
  behavior: ServiceFn | ServiceFn[];
  extras?: Record<string, AnyFn>;
  middlewares?: DEventHandler[];
  config?: IDActionConfig;
}
```

### `behavior`

Either a single `(e: DEvent) => any` or an array. Arrays run in order and
share the same `DEvent` (good for audit + main handler chains).

### `extras`

Route-level extras — same shape as service-level extras, but scoped to this
route. Merged into the service's extras namespace at boot.

### `middlewares`

Damba-style middleware: `(e: DEvent) => any`. Runs after service-level
middleware, before the behavior. See `service/README.md` for the layered chain.

### `config: IDActionConfig`

```ts
type IDActionConfig = {
  timeout?: { in?: number; out?: number };
  description?: string;
  validators?: {
    body?:   ZodSchema;
    params?: ZodSchema;
    query?:  ZodSchema;
    response?: { statusCode: number; schema: ZodSchema };
  };
};
```

---

## Zod validators

`config.validators.body | params | query` accept any Zod schema (anything with
a `.safeParse(input)` method). On failure the route responds with HTTP 400 and
a structured payload — see `route/IRoute.ts:addZodValidator` for the exact
shape:

```json
{
  "error": "VALIDATION_ERROR",
  "where": "body",
  "details": { /* result.error.flatten() */ }
}
```

On success the parsed value **replaces** `req[which]`, so downstream behaviors
get the typed/cleaned data:

```ts
import { z } from "zod";

const CreateUserBody = z.object({
  email: z.string().email(),
  name:  z.string().min(1).max(120),
});

"POST@/users": {
  method: "POST",
  behavior: createUser,
  config: { validators: { body: CreateUserBody } },
},

// inside createUser:
const body: z.infer<typeof CreateUserBody> = e.in.body; // safe to trust
```

The `validators.response` schema is captured for OpenAPI/docs generation but
is not enforced at runtime today.

---

## Timeouts

```ts
config: { timeout: { in: 30000, out: 30000 } }
```

`in` sets `req.setTimeout(ms)`; `out` sets `res.setTimeout(ms)`. Both are
forwarded straight to Node's socket timers — the framework does not add an
artificial deadline on top.

---

## Mounting order

```
1. Service-level middleware (params.service.middlewares)
2. Route-level middleware (behaviors["VERB@/path"].middlewares)
3. Validators (body / params / query) — replaces req[which] on success
4. Timeout middleware (if config.timeout)
5. Behavior(s) — the actual handler chain
```

Validators run **after** middlewares so middleware can shape the payload
before validation if needed (rare). Stop a request mid-pipeline by throwing a
`DambaError` or sending a response.

---

## `logRoute` flag

`AppConfig.logRoute: true` makes the router emit one line per mount:

```
Mount service: /users
GET    : /api/users/:id
POST   : /api/users
```

Useful when a route is missing or mounted at the wrong path. Set to `false` in
production to keep boot output clean.

---

## Auto-generated CRUD routes

When `entity` is set on a service and `ServiceConfig.crud.<action>.active` is
`true`, the framework appends additional routes under `crud_path`:

```
GET    <crud_path>/all
GET    <crud_path>/get/:id
GET    <crud_path>/get/:id/:relation
POST   <crud_path>/post
PATCH  <crud_path>/patch/:id
PUT    <crud_path>/put/:id
DELETE <crud_path>/delete/:id
```

Each uses the same `behavior config` shape as manual routes (`before` / `after`
hooks live in `ServiceConfig.crud.<action>`, not on a `IDActionConfig`). See
`service/README.md` for the CRUD hook flow.

---

## Common pitfalls

- **Key typos** — `"Get@/users"` (lowercase g) is silently skipped. Watch the
  `logRoute` output during boot.
- **Mixing manual + CRUD on the same path** — a manual `"GET@/get/:id"` will
  collide with the auto-mounted CRUD route. Disable the CRUD action or move
  one to a different path.
- **Forgetting to pass `method`** — the `method` field is checked at runtime
  by the router. Keep the verb in the key and field aligned.
- **Returning a Zod schema from a validator without `.safeParse`** — the
  validator silently no-ops. Make sure you pass the schema itself, not a wrapped
  config object.

---

## See also

- `service/README.md` — `createDambaService`, the `behaviors` map, behavior factories
- `policies/README.md` — authorization rules vs middleware
- `io/README.md` — Socket.io events alongside routes
- `IRoute.ts` source — `normalizePath`, `addZodValidator`, `asyncWrap`
