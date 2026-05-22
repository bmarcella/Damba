# Policies

A **policy** is a small, composable authorization or validation step that
reads the current `DEvent` and either passes or short-circuits the request
with an error response. Policies are not Express middleware — they're typed
units you can call inside a behavior, chain into a middleware, or compose
with each other.

Import path: `@Damba/v2/policies`

```ts
import {
  applyPolicies,
  policyMiddleware,
  allPolicies,
  anyPolicy,
  type Policy,
  type PolicyResult,
} from "@Damba/v2/policies";
```

---

## Policies vs middleware

| Concern | Policy | Middleware |
|---|---|---|
| Signature | `(e: DEvent) => void \| PolicyResult \| Promise<…>` | `(req, res, next)` or `(e: DEvent) => any` |
| Return value | Implicit pass / explicit `{ ok: false, … }` | Implicit pass / `next(err)` |
| Composition | `allPolicies(...)`, `anyPolicy(...)` | Order in array |
| Error shape | Standardized JSON `{ ok, code, message }` | Whatever you write |
| Best for | Auth checks, ownership, role gates | Cross-cutting concerns (logging, parsing) |

Rule of thumb: if it asks *"is this caller allowed?"*, write a policy. If it
asks *"how do I prepare the request?"*, write middleware.

---

## `PolicyResult`

```ts
type PolicyResult =
  | { ok: true }
  | { ok: false; status?: number; message?: string; code?: string };
```

A policy can:
- Return nothing → treated as `{ ok: true }`.
- Return `{ ok: true }` → explicit pass.
- Return `{ ok: false, … }` → short-circuits with HTTP status (default 403) and
  a typed JSON body.
- Send a response itself (`e.out.status(...).json(...)`) → the pipeline notices
  `headersSent` and stops.

Failure response shape:

```json
{
  "ok": false,
  "code": "POLICY_VIOLATION",
  "message": "Policy check failed"
}
```

`code` and `message` come from your `PolicyResult` if set; defaults are
`"POLICY_VIOLATION"` and `"Policy check failed"`. Status defaults to 403 —
override with `status: 401` for auth failures, `409` for conflicts, etc.

---

## The `Policy<TReq, TRes, TNext>` type

```ts
type Policy<TReq = Request, TRes = Response, TNext = NextFunction> = (
  e: DEvent<TReq, TRes, TNext>,
) => void | PolicyResult | Promise<void | PolicyResult>;
```

The generics let you carry your own augmented `Request` (with `payload`,
`DRepository`, `extras`, etc.) through the policy chain.

```ts
import type { Policy } from "@Damba/v2/policies";
import { DEvent } from "@App/damba.import"; // = DEvent<Request, Response, NextFunction>

export const mustBeAdmin: Policy = (e: DEvent) => {
  const roles: string[] = e.in.payload?.roles ?? [];
  if (!roles.includes("admin")) {
    return {
      ok: false,
      status: 403,
      code: "ADMIN_REQUIRED",
      message: "Admin role required",
    };
  }
  // implicit pass — no return needed
};
```

---

## `applyPolicies(e, ...policies)`

Run policies sequentially **inside** a behavior. Short-circuits on first
failure or if a policy already sent a response.

```ts
import { applyPolicies } from "@Damba/v2/policies";
import { mustBeAdmin, mustOwnResource } from "./policies";

export const updateBilling: BehaviorOf = (api?: DambaApi) => async (e) => {
  await applyPolicies(e, mustBeAdmin, mustOwnResource);
  if (e.out.headersSent) return; // a policy responded; nothing more to do

  // proceed with the actual work
  const updated = await api!.DSave(e.in.body);
  return e.out.json(updated);
};
```

Use `applyPolicies` when you need fine-grained control — e.g., running policies
conditionally based on the request body, or interleaving with other async work.

---

## `policyMiddleware(...policies)`

Wraps a policy chain into a single Damba-style middleware so you can attach it
at the service or route level — no manual `applyPolicies` call required.

```ts
import { policyMiddleware } from "@Damba/v2/policies";

createDambaService({
  service: {
    name: "billing",
    entity: Invoice,
    middlewares: [policyMiddleware(mustBeAdmin)], // all routes in this service
  },
  behaviors: {
    "POST@/charge": {
      method: "POST",
      behavior: chargeCard,
      middlewares: [policyMiddleware(mustOwnResource)], // additional on this route
    },
  },
});
```

The middleware swallows the request after a policy failure (doesn't call the
next handler), so the behavior never runs.

---

## `allPolicies(...policies)`

Alias for `policyMiddleware` — explicit "all must pass" semantics, useful when
read at the call site:

```ts
middlewares: [allPolicies(authenticated, mustBeAdmin, mustOwnResource)],
```

Functionally identical to `policyMiddleware(...)`. Pick the name that reads
better in context.

---

## `anyPolicy(...policies)`

Passes if **at least one** policy succeeds. If all fail, responds with the
last failure's status/code/message (or a 403 fallback).

```ts
import { anyPolicy } from "@Damba/v2/policies";

const editorOrOwner = anyPolicy(mustHaveRole("editor"), mustOwnResource);

"PATCH@/posts/:id": {
  method: "PATCH",
  behavior: patchPost,
  middlewares: [editorOrOwner],
},
```

Use sparingly — most authorization is conjunctive (all conditions must hold).
`anyPolicy` shines for role-OR-ownership patterns.

---

## Composing with auth

The framework's `authorization.check(roles)` returns Express-style middleware
that validates the JWT and populates `req.payload`. Policies typically run
**after** auth so they can read `e.in.payload?.id`, `e.in.payload?.orgId`, etc.

```ts
// service-level: auth first, then policies
middlewares: [
  AppConfig.authorization!.check(["user"]),    // populates req.payload
  policyMiddleware(mustHaveOrgContext, mustNotBeSuspended),
],
```

Inside a policy, treat `payload` as untrusted-until-checked — auth provides
identity, policies enforce business rules on top.

---

## Custom error codes

Use stable, screaming-snake-case codes — clients switch on them:

```ts
export const mustOwnResource: Policy = async (e) => {
  const id = e.in.params.id;
  const userId = e.in.payload?.id;
  const owns = await e.in.DRepository.DExists(Resource, { id, ownerId: userId });
  if (!owns) {
    return {
      ok: false,
      status: 403,
      code: "NOT_RESOURCE_OWNER",
      message: "You do not own this resource",
    };
  }
};
```

Then in the client:

```ts
const r = await fetch(...).then(r => r.json());
if (!r.ok && r.code === "NOT_RESOURCE_OWNER") {
  showOwnershipModal();
}
```

---

## Common pitfalls

- **Throwing from a policy.** Policies should return `PolicyResult`, not throw.
  An uncaught throw lands in the framework's error handler and reports as a
  500 instead of the intended 403.
- **Returning `false` instead of `{ ok: false, … }`.** The framework only checks
  the explicit shape — `return false` is treated as a pass.
- **Forgetting `await` inside `applyPolicies`.** It's async; without `await`
  the behavior runs before the policies finish.
- **Putting auth inside a policy.** Possible, but the framework already gives
  you `AppConfig.authorization.check(...)` — keep identity extraction there,
  reserve policies for business rules.

---

## See also

- `service/README.md` — middleware chain ordering
- `errors/` source — `ForbiddenError`, `UnauthorizedError` for when throw-style
  is the right answer
- `auth/AuthMiddleware.ts` — the JWT verifier that policies typically follow
