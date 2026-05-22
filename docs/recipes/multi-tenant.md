# Recipe — Multi-tenant queries

Damba pushes the current tenant ID through an AsyncLocalStorage context that
HTTP middleware, socket handlers, and queue workers all participate in. Every
query that touches tenant-scoped data should read from that context — never
from `req.headers` or `process.env` directly.

---

## 1. Wire the tenant header at boot

```ts
// in your Damba.start({ ... }) params:
queue: { tenant: "x-tenant", correlation: "x-correlation-id" },
```

The framework's middleware reads `req.header("x-tenant")` on every request,
defaults to `"default"` if missing, and calls
`runWithQueueContext({ keyPrefix: tenantId, correlationId }, …)`.

---

## 2. Read the tenant inside a behavior

```ts
import { getKeyPrefixStrict } from "damba-framework/service/QueuesBull";
import type { BehaviorOf, DambaApi } from "damba-framework";
import { Invoice } from "@Database/entities/Invoice";

const listInvoices: BehaviorOf = (api?: DambaApi) => async (e) => {
  const tenantId = getKeyPrefixStrict(); // throws if context missing — fail loud

  const items = await api!.DFindAll({ where: { tenantId } });
  return e.out.json(items);
};
```

Why `getKeyPrefixStrict` rather than `getKeyPrefix`?

- `getKeyPrefix("default")` is a soft read with a fallback. Good for
  framework boot, health checks, or genuinely tenant-less code.
- `getKeyPrefixStrict()` throws if there's no context. Good for everything
  else — if you're in a tenant-scoped code path and the ALS context is
  missing, that's a bug you want to fail on.

---

## 3. Or extract once into a helper

```ts
// helpers/tenant.ts
import { getKeyPrefixStrict } from "damba-framework/service/QueuesBull";

export const tenantWhere = <T extends object>(extra?: Partial<T>) => ({
  ...(extra ?? {}),
  tenantId: getKeyPrefixStrict(),
});
```

```ts
// behavior
const items = await api!.DFindAll({ where: tenantWhere<Invoice>({ status: "open" }) });
```

This keeps tenant scoping explicit in the call site without sprinkling
`getKeyPrefixStrict()` everywhere.

---

## 4. Inside socket handlers — same story

The framework wraps every socket event in `runWithQueueContext({ keyPrefix:
socket.data.tenantId, … })`. So `getKeyPrefixStrict()` works identically:

```ts
events: {
  "invoice:subscribe": {
    handler: async (socket, payload) => {
      const tenantId = getKeyPrefixStrict();
      socket.join(`tenant:${tenantId}`);
    },
  },
},
```

See `io/README.md` for the handshake flow.

---

## 5. Inside BullMQ workers — restore on the producer

`api.enqueue` automatically stamps `{ keyPrefix, correlationId }` onto the
job payload. The worker (in a separate process) restores the context before
calling tenant-scoped helpers:

```ts
// workers/invoice.run.ts
import { Worker } from "bullmq";
import { runWithQueueContext } from "damba-framework/service/QueuesBull";

new Worker("invoice.run_0", async (job) => {
  const { keyPrefix, correlationId, ...data } = job.data;

  return await runWithQueueContext({ keyPrefix, correlationId }, async () => {
    // tenantId is now available everywhere downstream
    const tenantId = getKeyPrefixStrict();
    // ... do tenant-scoped work
    return { ok: true, keyPrefix, correlationId };
  });
});
```

Return `keyPrefix` from the worker so the completed-listener on the producer
side can reconstruct the context too. See [`bullmq-worker.md`](./bullmq-worker.md)
for the full pattern.

---

## 6. Tenant-aware emission

Combine `getKeyPrefixStrict()` with `SocketRegistry` / `emitToUser`:

```ts
import { getKeyPrefixStrict } from "damba-framework/service/QueuesBull";
import { SocketRegistry } from "damba-framework/io/RegistrySocket";

export const notifyTenant = (event: string, payload: any) => {
  const tenantId = getKeyPrefixStrict();
  const io = SocketRegistry.io;
  io?.to(`tenant:${tenantId}`).emit(event, payload);
};
```

(Sockets must have called `socket.join(\`tenant:\${tenantId}\`)` on connect or
in a subscribe event — see `socket-room-emit.md`.)

---

## Common pitfalls

- **Reading the tenant from `req.headers` directly.** Skips the ALS context,
  doesn't work in queue workers or socket handlers. Always use
  `getKeyPrefix*`.
- **Forgetting the tenant filter on a `find`.** TypeORM has no idea about
  tenants — leaving `where: { id }` out of a tenant scope returns rows from
  any tenant. Wrap with the `tenantWhere` helper to make this obvious.
- **Setting `getKeyPrefixStrict()` in code that runs at module load.** No
  ALS context exists yet — use it inside request / event / job scopes only.
- **Using `getKeyPrefix("default")` in a tenant-sensitive path.** Hides
  missing-context bugs. Reserve the soft read for framework / health-check
  code that explicitly does not need a tenant.

---

## See also

- `service/QUEUES.md` — `runWithQueueContext`, `getKeyPrefix(Strict)`, sharding
- `io/README.md` — how the tenant flows from the socket handshake
- [BullMQ worker recipe](./bullmq-worker.md) — restoring context across processes
