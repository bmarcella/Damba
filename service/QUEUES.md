# Background jobs (BullMQ)

Damba wires BullMQ queues into your services so producing (`api.enqueue(...)`)
and consuming jobs uses the same tenant + correlation context as your HTTP
behaviors and socket events.

Import paths:

```ts
import {
  runWithQueueContext,
  getQueueContext,
  getKeyPrefix,
  getKeyPrefixStrict,
  shardForTenant,
  shardQueueName,
  __resetQueuesForTests,
  type QueueContext,
  type RedisConnectionFactory,
} from "@Damba/v2/service/QueuesBull";
import type { QueueEventsHandlers, QueueBehaviorContent } from "@Damba/v2/service/QueueService";
```

Service-level wiring lives on `createDambaService(...)`'s `service` block:

```ts
import { Queue, QueueEvents } from "bullmq";
import IORedis from "ioredis";

createDambaService({
  service: {
    name: "billing",
    entity: Invoice,
    redis: new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }),
    Queue,
    QueueEvents,
    queuePrefix: false,
    redisConnectionFactory: () =>
      new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null }),
  },
  queues: {
    "charge.process": {
      defaultJobName: "charge",
      options: { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
      events: {
        completed: (api, { jobId, returnvalue }) => { /* … */ },
        failed:    (api, { jobId, failedReason }) => { /* … */ },
      },
    },
  },
  behaviors: { /* … */ },
});
```

---

## The five required pieces

| Field | Why |
|---|---|
| `service.redis` | Shared `ioredis` connection used by the `Queue` constructor |
| `service.Queue` | BullMQ `Queue` ctor — framework calls `new Queue(name, …)` for each shard |
| `service.QueueEvents` | BullMQ `QueueEvents` ctor — framework calls `new QueueEvents(name, …)` per shard |
| `service.redisConnectionFactory` | **Required** — `QueueEvents` needs its own connection per instance (sharing one across multiple `QueueEvents` causes ECONNABORTED) |
| `queues[name].events` | `completed` / `failed` / `progress` callbacks invoked when the QueueEvents stream fires |

The framework warns at boot if `redisConnectionFactory` is missing and falls
back to `connection.duplicate()`, which is fragile under load. Always pass the
factory in production.

---

## Sharding by tenant

Damba pre-creates **N shards per queue** at boot (`process.env.QUEUE_SHARDS`,
default 3 at service-mount time / 128 at enqueue time — set both equal in your
env to keep them aligned). Jobs are sharded by tenant:

```
queueName = `${baseName}_${shardForTenant(tenantId, shardCount)}`
```

This isolates per-tenant noisy-neighbor effects while keeping the queue count
manageable. `shardForTenant` uses `sha1(tenantId) % shardCount` — deterministic
per tenant.

`shardQueueName(baseName, tenantId, shardCount)` is exported if you need to
compute the shard manually (rare).

---

## Enqueueing a job

From any HTTP behavior or socket handler:

```ts
const enqueueCharge: BehaviorOf = (api?: DambaApi) => async (e) => {
  const { id: userId } = e.in.payload!;
  const { id, full } = await api!.enqueue(
    "charge.process",                  // baseName (without shard suffix)
    { invoiceId: e.in.body.invoiceId },
    userId,                            // optional — populates `enqueueBy`
    { delay: 30_000 },                 // optional BullMQ job options
    "charge",                          // jobName (default "job")
  );
  return e.out.json({ jobId: id });
};
```

Under the hood `api.enqueue` reads the current `keyPrefix` from the queue ALS
(set by the HTTP middleware / socket dispatcher), shards the queue name, and
appends standard metadata to the payload:

```ts
{
  ...data,
  keyPrefix:    "<tenantId>",
  correlationId:"<from ALS>",
  enqueuedAt:   "<iso8601>",
  shardName:    "<baseName>_<shard>",
  enqueueBy:    "<userId>",
  from:         "<service.name>",
}
```

Workers receive this whole payload — read `keyPrefix` and `correlationId` to
restore context.

---

## Queue context (AsyncLocalStorage)

The framework runs every HTTP request and socket event inside
`runWithQueueContext({ keyPrefix, correlationId }, fn)`. Anywhere inside that
scope:

```ts
import { getQueueContext, getKeyPrefix, getKeyPrefixStrict } from "@Damba/v2/service/QueuesBull";

getQueueContext();           // { keyPrefix, correlationId } | undefined
getKeyPrefix("fallback");    // safe — returns "fallback" if outside ALS
getKeyPrefixStrict();        // throws if outside ALS — use in tenant-scoped paths
```

Use `getKeyPrefixStrict()` in code that **must** be tenant-isolated (DB
queries that filter by tenant, queue producers, etc.). The thrown error is
your alarm bell when isolation breaks.

### Manually entering / leaving a context

Workers and standalone scripts (not invoked by the HTTP / socket dispatchers)
must set the context themselves before reaching for `api.enqueue` or any
queue-aware helper:

```ts
await runWithQueueContext(
  { keyPrefix: tenantId, correlationId: requestId },
  async () => {
    await api.enqueue("backfill.run", { … });
  },
);
```

The framework does this for you for HTTP + sockets. Queue event handlers also
get it for free — see "Worker callbacks" below.

---

## Worker callbacks

`queues[name].events` accepts three optional callbacks:

```ts
type QueueEventsHandlers<API> = Partial<{
  completed: (api: API, ctx: { jobId: string; returnvalue?: any }) => any;
  failed:    (api: API, ctx: { jobId: string; failedReason?: string }) => any;
  progress:  (api: API, ctx: { jobId: string; data?: any }) => any;
}>;
```

The framework subscribes once per `(prefix, queueName, event)` triple — listener
deduplication is handled in `queueListenerRegistry` so calling
`createDambaService` twice with the same queue does not double-fire callbacks.

### Context reconstruction

`QueueEvents` callbacks run **outside** the original request's ALS. The
framework rebuilds the context from the event payload (`returnvalue`,
`failedReason`, or progress `data`) by looking for:

```
{ keyPrefix, correlationId }
{ tenantId } / { tenant }
{ meta: { keyPrefix, correlationId } }
{ stereotype: { … } }     // legacy convention
{ ctx: { … } }
```

If your worker returns a value, include the tenant fields so downstream
listeners don't lose context:

```ts
// in your BullMQ worker process function
return {
  ok: true,
  keyPrefix: tenantId,         // ← lets the completed listener resume context
  correlationId,
  amountCharged: 42,
};
```

`extractQueueContextFromEventPayload` falls back to the shard's prefix and
finally `"default"` if no tenant info is found — better than nothing, but
explicit is best.

---

## Listening to your own queue from another service

The queue registry is process-global (`globalThis.__damba_bullmq_registry__`)
so two services in the same process can subscribe to the same queue name
without re-creating it. Just declare the same `queues[name]` block — the
listener registry deduplicates per `(prefix, name, event)`.

---

## Direct queue access

Need to call BullMQ methods the framework doesn't proxy (e.g. `queue.getJob`,
`queue.pause`, `queue.drain`)?

```ts
const q = api.queue<Queue>("charge.process_0"); // pass the full sharded name
const job = await q.getJob(jobId);
await q.pause();
```

`api.queue(name)` returns the cached BullMQ `Queue` instance for that exact
name (no sharding helper). Compose with `shardQueueName(base, tenantId)` if
you want the tenant-aware shard.

---

## Test reset

Bring down all cached queues, queueEvents, listener keys, and the connection
registry between test runs:

```ts
import { __resetQueuesForTests } from "@Damba/v2/service/QueuesBull";

afterEach(() => {
  __resetQueuesForTests();
});
```

This is the same hook the framework's de-static work in Phase 2 builds on —
combine with `DambaApp.shutdown()` for full teardown.

---

## End-to-end: producer + worker + listener

```ts
// 1. The producer (an HTTP behavior)
const startBackup: BehaviorOf = (api?: DambaApi) => async (e) => {
  const { id } = await api!.enqueue("backup.run", {
    projectId: e.in.params.projectId,
  });
  return e.out.json({ jobId: id });
};

// 2. The worker (separate process — workers/ package)
import { Worker } from "bullmq";
import { runWithQueueContext } from "@Damba/v2/service/QueuesBull";

new Worker(
  "backup.run_0",   // sharded name
  async (job) => {
    const { keyPrefix, correlationId, projectId } = job.data;
    return await runWithQueueContext({ keyPrefix, correlationId }, async () => {
      // do the work — tenant-scoped helpers resolve correctly
      return { ok: true, keyPrefix, correlationId, projectId };
    });
  },
  { connection: new IORedis(process.env.REDIS_URL!) },
);

// 3. The listener (declared on the producing service)
queues: {
  "backup.run": {
    events: {
      completed: (api, { jobId, returnvalue }) => {
        // returnvalue.keyPrefix restored the ALS context
        // → emitToUser, DB writes, etc. all see the right tenant
        emitToUser(returnvalue.userId, "backup:completed", { jobId });
      },
      failed: (api, { jobId, failedReason }) => {
        console.error("backup failed", jobId, failedReason);
      },
    },
  },
},
```

---

## Common pitfalls

- **Sharing one ioredis connection across multiple `QueueEvents`.** Causes
  `ECONNABORTED`. Always provide `service.redisConnectionFactory`.
- **`QUEUE_SHARDS` mismatch between producer + worker.** If your service-mount
  default is 3 and `api.enqueue` defaults to 128, jobs land on shards the
  worker isn't subscribed to. Set the env var explicitly and consistently.
- **Worker forgets to return `keyPrefix`.** The completed-listener falls back
  to the shard prefix or `"default"` — fine for log-only listeners, broken
  for tenant-scoped writes.
- **Calling `getKeyPrefixStrict()` from framework boot.** No ALS context yet —
  throws. Use `getKeyPrefix("default")` in framework / health-check paths.
- **Re-running boot in tests without `__resetQueuesForTests()`.** The global
  registry caches everything; second boot reuses stale queue references.
- **Reading `getQueueContext()` inside a `QueueEvents.completed` callback that
  the framework set up.** It works — the framework rewraps the listener with
  `runWithQueueContext`. But if you wire your own `qe.on("completed", …)`
  directly, you're outside the ALS and need to call `runWithQueueContext`
  yourself.

---

## See also

- `service/README.md` — service definition + `api.enqueue` surface
- `io/README.md` — sockets share the same ALS bridge
- `QueuesBull.ts` source — sharding, registry, context reconstruction
- `QueueService.ts` source — `QueueEventsHandlers` and `QueueBehaviorContent`
  type definitions
