# Security audit — damba-v2 2.0.0

**Date:** 2026-12-10
**Scope:** static read of the framework source (`index.ts`, `auth/`, `io/`, `service/`, `route/`, `config/`, `errors/`, `helper/`, `ui/`). Nothing was executed, no dependency audit (`npm audit`) was run, no penetration test was done.
**Status:** findings written first, then the code fixes listed in [Remediation](#remediation) were applied the same day. The fixes are typechecked (`tsc --noEmit` passes) but **not yet covered by new tests**, and the existing suite has not been re-run.

Severity: **High** = exploitable or unsafe by default, **Medium** = unsafe in common setups or a real bug, **Low** = hardening / hygiene.

## Summary

| # | Severity | Finding |
|---|---|---|
| 1 | High | Auto-generated CRUD routes are enabled by default with no authentication |
| 2 | High | Socket.io `tenantId` / `userId` are taken from the client handshake without verification |
| 3 | High | A hard-coded JWT secret is exported by the package |
| 4 | Medium | `GenTokenJwt` default expiry is probably milliseconds, not seconds |
| 5 | Medium | CORS allowlist (`checkOrigin`) is not applied by the `cors` package |
| 6 | Medium | `isSecure` on the docs UI is declared but never enforced; docs are public by default |
| 7 | Medium | Missing event-handler token check throws inside an async socket handler |
| 8 | Medium | Tenant context comes from an unauthenticated HTTP header |
| 9 | Medium | No security headers, rate limiting or CSRF protection |
| 10 | Medium | `DambaHttp` logs bearer tokens and sends malformed requests |
| 11 | Low | Auth error handling is inconsistent with the `DambaError` shapes |
| 12 | Low | Personal e-mail address and app-specific branding in `mail/MailService.ts` (a reference example, not used by the framework) |
| 13 | Low | Static singletons contradict the "no global state" claim |
| 14 | Low | JWT algorithms are not pinned; sessions use the default in-memory store |

## Findings

### 1. CRUD routes are open by default (High)

`createDambaService` calls `runCrud()` whenever an `entity` is given (`service/DambaService.ts`, in `done()`), and `DefaultDCrudValues` sets `active: true` for `get`, `all`, `post`, `patch`, `put` and `delete`, with `middlewares: []`. A service declared with only an entity therefore exposes full read and write access to that table under `crud_path` (default `/damba`) to anyone who can reach the server.

**Recommendation:** make CRUD opt-in, or default to `active: false`; at minimum require an explicit `middlewares` entry (or a global `authorize`) before mounting write routes, and document it prominently. Until then, every example and recipe should show disabling the routes you do not need.

### 2. Socket identity is client-supplied (High)

`io/DambaIO.ts` reads `tenantId`, `userId`, `correlationId` and `token` from `socket.handshake.auth`, stores them in `socket.data`, and immediately calls `SocketRegistry.bindUser(socket, userId)`. Nothing verifies the token at connection time. A client can claim any `userId` and receive everything sent with `emitToUser`, and claim any `tenantId`, which then becomes the queue/ALS `keyPrefix` for its events. Token verification only happens later, inside optional per-event middleware (`authorizeSocket`), and handlers without middleware run with the spoofed identity.

**Recommendation:** verify the token during the connection handshake (Socket.io `io.use`), derive `userId` and `tenantId` from the verified payload only, and ignore those fields in `handshake.auth`.

### 3. Hard-coded secret (High)

`auth/AuthMiddleware.ts` exports `secretKeyCommon = "08V5J1vven"`. It ships in the published package. If any consumer signs tokens with it, anyone can forge tokens.

**Recommendation:** remove the constant (breaking change, note it in the changelog) and require the key from the application's configuration. Treat the value as compromised.

### 4. Token expiry units (Medium)

`GenTokenJwt` defaults `ex` to `(3600 * 24 * 31).toString()`, a string. `jsonwebtoken` interprets a numeric *string* as milliseconds, so the intended 31-day lifetime becomes about 45 minutes. Pass a number (seconds) or a string with a unit (`"31d"`).

### 5. CORS allowlist ignored (Medium)

`CorsConfig.corsOptions` is typed with a `checkOrigin` callback, but `index.ts` forwards `corsOptions` unchanged to the `cors` package, which reads `origin`, not `checkOrigin`. The allowlist is silently not enforced, and `credentials: true` is set. Map `checkOrigin` to `origin` (or rename the field) and add a test.

### 6. Docs exposed, `isSecure` not enforced (Medium)

`Damba.start` mounts the API docs UI at `/api/docs` and the extras UI at `/extras/docs` by default. The `isSecure` flag in `DocsUiMount` is stored but never read, so the documentation of every route is public in production. Enforce `isSecure` (require auth) or default the UIs to disabled when `NODE_ENV=production`.

### 7. Unhandled rejection in socket handler (Medium)

In `DambaIO.init`, an event with middleware but no token does `throw new Error("No token provided")` inside an async listener. The rejection is not caught, which crashes the process on modern Node by default. Reply through the callback or disconnect instead of throwing.

### 8. Tenant from an unauthenticated header (Medium)

`registerMiddleware` in `index.ts` reads the tenant from the configurable header (for example `x-tenant`) before any authentication and falls back to `"default"`. That is acceptable only behind a gateway that sets or strips the header. Document that requirement, and offer an option to derive the tenant from the verified JWT.

### 9. Missing baseline protections (Medium)

The framework sets no security headers (no `helmet`), does not disable `X-Powered-By`, has no rate limiting, and no CSRF protection for cookie sessions. Body-size limits are configurable but have no default. Document these as application responsibilities with a recommended middleware stack, or add opt-in config for them.

### 10. `DambaHttp` helper (Medium)

`getHeaders` does `console.log(h)`, printing the bearer token, and never returns the headers, so authenticated GET/DELETE calls send none. `patch` and `put` pass the headers object in the data position. Fix or remove the class.

### 11. Inconsistent auth errors (Low)

`authorize` answers with `{ error: ... }` and uses 403 for an expired token, while the rest of the framework returns `{ ok: false, code, message }` from `DambaError`. Use one shape, and 401 for expired tokens. It also logs raw errors with `console.log`.

### 12. Personal data and app-specific code (Low)

`mail/MailService.ts` contains a personal e-mail address in `test`, a hard-coded service name and French messages signed by another product. Remove them from a public package and make mail templates configurable.

### 13. Global state (Low)

`DambaIO._dio` and `DambaGoogleAuth._instance` are process-wide singletons: a second app in the same process silently reuses the first one's Socket.io wrapper. This conflicts with the "isolated instances" claim in the README.

### 14. Hardening (Low)

- `jwt.verify` is called without an `algorithms` list. Pin it (for example `["HS256"]`).
- `express-session` with no `store` uses `MemoryStore`, which leaks memory and does not scale. Document a production store.
- Cookie `secure: false` appears in the example; call out `true` for production.
- `AppDataSource` defaults to `synchronize = true`, which can alter or drop schema on a live database. Default it to `false` for production.

## Remediation

| # | Status | Change |
|---|---|---|
| 1 | Fixed (breaking) | `DefaultDCrudValues` now has every action disabled; `EnabledDCrudValues` opts in. Documented in `service/README.md`. |
| 2 | Fixed (breaking) | New `socket.authenticate` hook. `userId` / `tenantId` come only from it; without it, client-sent values are ignored. A rejected socket is disconnected. |
| 3 | Fixed (breaking) | `secretKeyCommon` removed. Treat the old value as compromised. |
| 4 | Fixed | `GenTokenJwt` default expiry is the number `2678400` (seconds); the parameter accepts `string \| number`. |
| 5 | Fixed | `checkOrigin` is mapped to the `cors` package's `origin`. |
| 6 | Partly fixed | The docs UIs are no longer mounted by default when `NODE_ENV=production`. `isSecure` is still not enforced; its comment now says so. |
| 7 | Fixed | A missing token now answers through the callback instead of throwing. |
| 8 | Open | Documentation only: set or strip the tenant header at your gateway. |
| 9 | Partly fixed | `X-Powered-By` is disabled. Headers, rate limiting and CSRF remain the application's job. |
| 10 | Fixed | `DambaHttp` no longer logs the token, returns its headers, and passes them in the right argument. |
| 11 | Partly fixed | Expired tokens answer 401. Error shape is unchanged (`{ error }`). |
| 12 | Fixed | The `mail/` folder is no longer part of the package: it is untracked (git-ignored), not built, not exported, and `nodemailer` is no longer a dependency. |
| 13 | Partly fixed | `DambaIO.init` returns a new instance per app. `DambaGoogleAuth` is still a singleton. |
| 14 | Partly fixed | `synchronize` defaults to `false` when `NODE_ENV=production`. JWT algorithms are not pinned (the key may be asymmetric); `MemoryStore` remains the default session store. |

Also fixed: two stale `../../v2/...` imports that broke `npm run typecheck`.

## What looked sound

- The error handler hides internal messages for 5xx errors and only includes stacks when explicitly enabled.
- Zod validators can be attached per route to body, params and query.
- Policies short-circuit and return a stable JSON shape.
- Graceful shutdown is idempotent and time-limited.

## Not covered

Dependency vulnerabilities (`npm audit`), runtime testing, fuzzing, load testing, the BullMQ worker side, the Google OAuth flow end to end, and any application code built on the framework.
