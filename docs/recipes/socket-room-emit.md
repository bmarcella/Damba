# Recipe — Socket room emit

Broadcast to a subset of connected sockets without holding socket references.
Use Socket.io's built-in rooms for the routing, and Damba's `SocketRegistry`
helpers for ad-hoc lookups by user or request.

---

## Join a room on connect or subscribe

The framework already sets `socket.data.tenantId` and `socket.data.userId`
from the handshake. Use those to join the right rooms:

```ts
events: {
  "chat:subscribe": {
    handler: async (socket, payload) => {
      const { roomId } = payload as { roomId: string };
      socket.join(`room:${roomId}`);
      // also join the tenant-scoped room
      socket.join(`tenant:${socket.data.tenantId}`);
    },
  },
  "chat:unsubscribe": {
    handler: async (socket, payload) => {
      const { roomId } = payload as { roomId: string };
      socket.leave(`room:${roomId}`);
    },
  },
},
```

Joining a room is cheap — Socket.io tracks membership in memory.

---

## Emit from another socket handler

`io` is the fourth argument of every event handler:

```ts
events: {
  "chat:send": {
    handler: async (socket, payload, _cb, io) => {
      const { roomId, text } = payload;
      io.to(`room:${roomId}`).emit("chat:message", {
        from: socket.data.userId,
        text,
        sentAt: new Date().toISOString(),
      });
    },
  },
},
```

The sender itself receives the broadcast too. To exclude the sender, use
`socket.to(room).emit(...)` instead of `io.to(room).emit(...)`.

---

## Emit from an HTTP behavior

Pull the `io` server out of `SocketRegistry`:

```ts
import { SocketRegistry } from "damba-framework/io/RegistrySocket";
import type { BehaviorOf, DambaApi } from "damba-framework";

const announceMaintenance: BehaviorOf = (api?: DambaApi) => async (e) => {
  const tenantId = api!.env.must("TENANT_ID"); // example — use ALS in real code
  const io = SocketRegistry.io;
  io?.to(`tenant:${tenantId}`).emit("system:maintenance", {
    startsAt: e.in.body.startsAt,
  });
  return e.out.json({ ok: true });
};
```

`SocketRegistry.io` is `undefined` until `DambaApp` boots; in tests use
`SocketRegistry.reset()` between cases or instantiate your own
`SocketRegistry`.

---

## Emit to a specific user (no rooms needed)

`emitToUser` finds every socket bound to that user ID via
`SocketRegistry.bindUser(socket, userId)` — which the framework does
automatically on connect when `socket.handshake.auth.userId` is set.

```ts
import { emitToUser } from "damba-framework/io/RegistrySocket";

emitToUser("user_abc", "notification:received", {
  kind: "invoice.paid",
  amount: 42,
});
```

Useful for cross-cutting fan-out (mail notifications, billing events) where
you don't want to maintain a room per user.

---

## Emit from a BullMQ completed-listener

The framework wraps `QueueEvents.completed` callbacks in
`runWithQueueContext`, so the same patterns work from queue listeners:

```ts
import { emitToUser } from "damba-framework/io/RegistrySocket";
import { getKeyPrefixStrict } from "damba-framework/service/QueuesBull";

queues: {
  "backup.run": {
    events: {
      completed: (api, { jobId, returnvalue }) => {
        const userId = returnvalue.userId;
        const tenantId = getKeyPrefixStrict();
        const io = SocketRegistry.io;

        emitToUser(userId, "backup:done", { jobId });
        io?.to(`tenant:${tenantId}`).emit("audit:backup", { jobId });
      },
    },
  },
},
```

Make sure your worker returned `keyPrefix` and `userId` in the job result —
the framework reads `keyPrefix` to restore tenant context.

---

## Common pitfalls

- **Forgetting `socket.join(room)`.** Emitting to a room nobody is in is a
  no-op. Verify membership with `socket.rooms` (a `Set<string>`).
- **Using a public string as a room name.** `room:${chatId}` is fine; just
  remember anyone who knows the room name can `socket.join` it — gate the
  subscribe with a policy.
- **Emitting from inside `socket.handshake.auth` middleware.** The socket
  isn't fully registered yet. Wait for `onConnect` or any event handler.
- **Relying on `socket.id` for routing.** It changes across reconnects —
  pin to user IDs or correlation IDs via `SocketRegistry.bind*`.
- **Tenant cross-talk.** `io.emit(event, …)` (no room) broadcasts to *every*
  socket including other tenants. Default to room-scoped emits and reserve
  `emitAll` for genuine app-wide announcements.

---

## See also

- `io/README.md` — `SocketRegistry`, `emitAll`, `emitToUser`, `emitToRequest`,
  the handshake auth flow
- [Multi-tenant queries](./multi-tenant.md) — using `getKeyPrefix*` for the
  tenant ID
- [BullMQ worker](./bullmq-worker.md) — emitting from a worker via the
  completed listener
