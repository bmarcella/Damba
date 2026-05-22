# Sockets (IO)

Damba's Socket.io wrapper. Handles the connection handshake, attaches tenant
+ user + correlation metadata to every socket, dispatches messages through the
same `DambaApi` your HTTP behaviors use, and tracks every live socket in a
registry so the rest of the app can push events without holding socket
references.

Import paths:

```ts
import type { SocketConfig } from "@Damba/v2/config/IAppConfig";
import { SocketRegistry, emitToUser, emitToRequest, emitAll } from "@Damba/v2/IO/RegistrySocket";
```

You configure sockets in `IAppConfig.socket`; the framework instantiates
`DambaIOApp` and binds it for you.

---

## Architecture

```
io (Socket.io Server)        ← created by AppConfig.socket.launch(httpServer)
  └─ DambaIOApp              ← framework wrapper (DambaApp.dambaIo)
      ├─ handshake auth      ← reads tenantId / userId / correlationId / token
      ├─ SocketRegistry      ← addSocket / bindUser / bindRequest
      ├─ per-event dispatch  ← middleware chain → handler → callback
      └─ ALS bridges         ← runWithQueueContext + RegistryContext
```

Sockets share the **same** request lifecycle primitives as HTTP routes —
tenant ID, correlation ID, AsyncLocalStorage context — so a handler that
calls `api.enqueue(...)` or `api.DSave(...)` works identically whether it
was invoked over HTTP or a socket event.

---

## Handshake authentication

Clients connect with auth metadata on the handshake:

```ts
import { io } from "socket.io-client";

const socket = io("https://api.example.com", {
  auth: {
    tenantId: "acme",
    userId:   "user_abc",
    correlationId: "req_42",
    token: "<jwt>",
  },
});
```

`DambaIOApp.init()` reads `socket.handshake.auth` once on connect and copies
the values onto `socket.data`:

| `socket.data.*` | Source | Default |
|---|---|---|
| `tenantId` | `handshake.auth.tenantId` | `"default"` |
| `userId` | `handshake.auth.userId` | `undefined` |
| `correlationId` | `handshake.auth.correlationId` | `undefined` |
| `token` | `handshake.auth.token` | `undefined` |
| `requestId` | generated per-message | `correlationId-encoded\|uuid` |

`tenantId` and `userId` then feed `SocketRegistry.bindUser(socket, userId)`
so `emitToUser(userId, ...)` works from anywhere in the app.

---

## Defining socket events

Events live alongside HTTP routes on a service definition:

```ts
import { createDambaService, type Extras } from "@Damba/v2";

export default createDambaService({
  service: { name: "chat", entity: Message },
  events: {
    "chat:send": {
      handler: async (socket, payload, callback, io) => {
        // ... do work
        return { ok: true };
      },
      middleware: [requireToken, requireRoom],
    },
    "chat:join": {
      handler: async (socket, payload) => {
        socket.join(payload.roomId);
      },
    },
  },
  behaviors: { /* HTTP routes */ },
});
```

The event name is registered on every connected socket via `socket.on(name, …)`.
The framework prefixes the per-service simple name when invoked through
`api.on(name, …)` (e.g. `chat:chat:send`), but the `events: {}` map keys are
used as-is.

### Handler signature

```ts
type EventHandler<TPayload = any, S = any, IO = any> = (
  socket: S,
  payload?: TPayload,
  callback?: (response: any) => void,
  io?: IO,
) => void | any | Promise<void | any>;
```

Return a value (or array if `handler` is an array) and the framework wraps
it into a standardized callback response:

```ts
{
  ok: true,
  tenant_id: "acme",
  correlationId: "req_42",
  requestId: "req_42|9c…",
  userId: "user_abc",
  payload,
  data,        // your return value
  event,
}
```

On throw, the framework responds via the callback with `ok: false` and
`error: e.message`.

### Multiple handlers

```ts
events: {
  "chat:send": {
    handler: [auditEvent, saveMessage, broadcastMessage], // run in order
  },
}
```

Each handler runs with the same socket + payload. Returns are collected into
an array if a callback is present.

### Strictly-typed events

```ts
import type { SocketEventHandlerChain } from "@Damba/v2/service/IServiceDamba";

type ChatEvents = {
  "chat:send": { roomId: string; text: string };
  "chat:join": { roomId: string };
};

const events: SocketEventHandlerChain<ChatEvents> = {
  "chat:send": { handler: async (s, p) => { /* p.roomId is string */ } },
  "chat:join": { handler: async (s, p) => { /* p.roomId is string */ } },
};
```

---

## Event middleware

Each event can declare a middleware chain. Middlewares are
`(socket, payload, callback, io) => Socket | undefined | Promise<…>` —
returning `undefined` rejects the message and **disconnects the socket**.

```ts
import type { SocketMiddleware } from "@Damba/v2/service/IServiceDamba";

const requireToken: SocketMiddleware = async (socket, payload) => {
  const token = payload?.token ?? socket.data.token;
  if (!token) return undefined; // disconnect
  return socket;
};

events: {
  "chat:send": {
    handler: sendMessage,
    middleware: [requireToken, verifyTokenSignature, requireRoom],
  },
}
```

The framework also throws on `"No token provided"` if neither `payload.token`
nor `socket.data.token` is set when middleware is present — keep that in mind
when wiring auth-less events.

---

## Per-message context propagation

Every event invocation:

1. Reads `correlationId` from (in order) `payload.correlationId`,
   `socket.data.correlationId`, `socket.handshake.auth.correlationId`.
2. Rotates `socket.data.requestId` — old binding unbound, new binding added in
   `SocketRegistry`.
3. Wraps the handler in `runWithQueueContext({ keyPrefix: tenantId, correlationId }, …)`
   so any downstream `api.enqueue(...)` / queue helpers inherit tenant +
   correlation.
4. Wraps that in `RegistryContext.run({}, …)` for per-event registry scope.

This means a socket handler that enqueues a job will see the **same tenant
sharding** as an HTTP behavior — no manual context plumbing.

---

## `SocketRegistry`

Process-wide tracker for live sockets. Static methods forward to a default
instance; you can also instantiate `new SocketRegistry()` for tests.

```ts
import { SocketRegistry } from "@Damba/v2/IO/RegistrySocket";

SocketRegistry.io;                          // the Socket.io Server (set at boot)
SocketRegistry.stats();                     // { sockets, requestKeys, userKeys }

SocketRegistry.bindUser(socket, "user_abc");
SocketRegistry.unbindUser(socket, "user_abc");

SocketRegistry.bindRequest(socket, "req_42");
SocketRegistry.unbindRequest(socket, "req_42");

SocketRegistry.socketsForUser("user_abc");      // Set<SocketLike> | undefined
SocketRegistry.socketsForRequest("req_42");     // Set<SocketLike> | undefined

SocketRegistry.reset();                         // test teardown — clears the default
```

Or, via the per-app handle:

```ts
const app = await Damba.start(params);
app.sockets.stats();
```

---

## Pushing events from outside a socket handler

Three top-level helpers do the room/socket lookup for you:

```ts
import { emitAll, emitToUser, emitToRequest } from "@Damba/v2/IO/RegistrySocket";

emitAll("app:announcement", { message: "deploy in 5m" });
emitToUser("user_abc", "notification:received", payload);
emitToRequest("req_42", "task:progress", { percent: 60 });
```

They each iterate the matching sockets and swallow per-socket errors so one
broken connection doesn't break the broadcast.

Use these from HTTP behaviors, BullMQ worker callbacks, or anywhere else — they
do not require an active `DambaContext`.

---

## Lifecycle hooks

`AppConfig.socket` accepts user-defined hooks:

```ts
export const socketConfig: SocketConfig = {
  launch: (httpServer) => new Server(httpServer, { /* opts */ }),
  onConnect: (socket) => {
    // fires after framework has set socket.data and bound to registries
  },
  onDisconnect: (socket, reason) => {
    // fires before framework removes from registries
  },
  onConnectError: (err) => { /* engine.io connection_error */ },
  onError: (socket, err) => { /* runtime socket error */ },
  onMessage: (socket, data) => { /* socket.on("message", …) */ },
};
```

`launch` is the only required field — it returns the `io` server that
`DambaApp` then wraps. The rest are optional observability hooks.

---

## Shutdown

`DambaIOApp.shutdown()` disconnects every tracked socket and closes the io
server. Idempotent. Triggered automatically by `DambaApp.shutdown()` and by
process signals (SIGINT / SIGTERM) when the user wires shutdown via
`AppConfig.processes`.

```ts
await app.shutdown({ timeoutMs: 10_000 });   // cascades to dambaIo.shutdown()
// or
await app.dambaIo?.shutdown();               // sockets only
```

---

## Common pitfalls

- **Event keys collide with HTTP route keys.** They don't — HTTP keys are
  `"VERB@/path"`, sockets are plain strings — but watch for typos.
- **Forgetting `redisConnectionFactory` when also using queues.** Sockets
  themselves don't need it, but if the same service declares `queues`,
  `QueueEvents` needs a dedicated connection. See `service/QUEUES.md`.
- **Calling `socket.data.userId` before `onConnect` runs.** It's set in the
  framework's connection handler — your `onConnect` runs after, so you're
  safe there.
- **Expecting middleware to return modified payloads.** Middleware returns the
  socket (possibly augmented) — the payload mutation is on `socket.data`, not
  the return.
- **Relying on `socket.handshake.auth.correlationId` mid-session.** It's only
  read once on connect; per-message updates come from `payload.correlationId`.
- **Calling `SocketRegistry.io` before the server starts.** Returns `undefined`
  until `DambaApp` boots and calls `SocketRegistry.init({ io })`.

---

## See also

- `service/README.md` — declaring `events: { … }` on a service
- `service/QUEUES.md` — ALS context shared with queue workers
- `RegistrySocket.ts` source — `SocketRegistry`, `emitAll`, `emitToUser`,
  `emitToRequest`
- `DambaIO.ts` source — the full handshake + dispatch implementation
