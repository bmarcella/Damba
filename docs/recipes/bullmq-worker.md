# Recipe — BullMQ worker (separate process)

`api.enqueue(...)` produces jobs from inside your Damba app. The worker that
consumes them runs in a **separate Node.js process** so heavy work doesn't
block the HTTP / socket event loop. This recipe is the standard layout for
that worker.

---

## Producer side (recap)

```ts
// inside an HTTP behavior — service has Queue + QueueEvents + redisConnectionFactory wired
const { id } = await api!.enqueue(
  "report.generate",          // base name (framework appends the shard suffix)
  { projectId: e.in.body.projectId },
  e.in.payload?.id,           // optional — populates enqueueBy on the payload
);
return e.out.json({ jobId: id });
```

The framework stamps the job's data with:

```ts
{
  ...originalData,
  keyPrefix: tenantId,
  correlationId,
  enqueuedAt:  "<iso8601>",
  shardName:   "report.generate_3",   // example
  enqueueBy:   "<userId>",
  from:        "<service.name>",
}
```

---

## Worker process

```ts
// workers/report.generate.ts
import "reflect-metadata";
import "dotenv/config";
import { Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { runWithQueueContext, getKeyPrefixStrict } from "damba-framework/service/QueuesBull";
import { initOrm } from "../db";
import { DambaRepository } from "damba-framework/dao";
import { Project } from "@Database/entities/Project";

const SHARDS = Number(process.env.QUEUE_SHARDS ?? 3);
const REDIS_URL = process.env.REDIS_URL!;

async function main() {
  const db = await initOrm();
  const repo = DambaRepository.init(db.dataSource);

  // One worker instance per shard — BullMQ spawns its own listener per name.
  for (let i = 0; i < SHARDS; i++) {
    const shardName = `report.generate_${i}`;

    new Worker(
      shardName,
      async (job: Job) => {
        const { keyPrefix, correlationId, projectId } = job.data;

        // Restore tenant + correlation context for the entire handler body
        return await runWithQueueContext({ keyPrefix, correlationId }, async () => {
          const tenantId = getKeyPrefixStrict();

          // Tenant-scoped read
          const project = await repo.DGet1(Project, {
            where: { id: projectId, tenantId },
          });
          if (!project) throw new Error(`project ${projectId} not found`);

          // ... do the actual report generation
          const url = await generateReport(project);

          // IMPORTANT: include keyPrefix in the return so the producer's
          // QueueEvents.completed listener can reconstruct context
          return { ok: true, keyPrefix, correlationId, url };
        });
      },
      {
        connection: new IORedis(REDIS_URL, { maxRetriesPerRequest: null }),
        concurrency: 4,
      },
    );

    console.log(`[worker] listening on ${shardName}`);
  }
}

main().catch((err) => {
  console.error("worker boot failed", err);
  process.exit(1);
});

async function generateReport(project: any): Promise<string> {
  // ... your work
  return "https://example.com/reports/" + project.id + ".pdf";
}
```

---

## Why a worker process (and not a `Damba.start` boot)?

- **No HTTP server.** A worker doesn't need Express; it just connects to Redis
  and runs job handlers.
- **Independent scaling.** Spin up more worker instances during peak load
  without doubling your API capacity.
- **Crash isolation.** A buggy worker can OOM without taking down the API.
- **Different deploy cadence.** Bumping worker code doesn't require an API
  restart.

Workers do share Damba pieces — `DambaRepository`, `runWithQueueContext`,
the env helpers. They just skip the HTTP/socket boot.

---

## Listener on the producer side

When a job finishes, the producer's `QueueEvents.completed` callback fires.
The framework rebuilds context from the `returnvalue` you returned:

```ts
// inside the producing service
queues: {
  "report.generate": {
    events: {
      completed: (api, { jobId, returnvalue }) => {
        // returnvalue.keyPrefix already restored the tenant context
        const userId = returnvalue.userId; // if you stuffed it into the result
        emitToUser(userId, "report:ready", { jobId, url: returnvalue.url });
      },
      failed: (api, { jobId, failedReason }) => {
        console.error(`report.generate ${jobId} failed:`, failedReason);
      },
    },
  },
},
```

If you don't return `keyPrefix`, the listener falls back to the shard prefix
or `"default"` — fine for logging, broken for tenant-scoped writes.

---

## Shard count must match

The producer service mounts N shards based on `process.env.QUEUE_SHARDS`
(default 3 in `createDambaService`'s wiring). `api.enqueue` defaults to 128
when sharding the queue name. **Set the env var on both processes** and read
it explicitly in your worker:

```ts
const SHARDS = Number(process.env.QUEUE_SHARDS ?? 3);
```

If they mismatch, jobs land on shards no worker is subscribed to.

---

## Graceful shutdown

```ts
process.on("SIGTERM", async () => {
  for (const w of workers) await w.close();
  await db.orm.shutdown("SIGTERM");
  process.exit(0);
});
```

`worker.close()` lets the in-flight job finish before exiting. Pair with a
`stopTimeout` on your BullMQ config if you want a hard ceiling.

---

## Test reset

Workers don't go through `DambaApp.shutdown`, so the global queue registry is
not cleaned automatically between test runs. Use:

```ts
import { __resetQueuesForTests } from "damba-framework/service/QueuesBull";

afterEach(() => __resetQueuesForTests());
```

---

## Common pitfalls

- **Returning data without `keyPrefix`.** Producer-side listeners lose tenant
  context. Always stuff it into the result.
- **Sharing one ioredis connection between Worker and QueueEvents.** Causes
  `ECONNABORTED`. Use `connection.duplicate()` or — better — instantiate
  a fresh `IORedis` per role.
- **Calling `runWithQueueContext` inside the handler but doing async work
  outside the returned promise.** ALS context only covers the synchronous +
  awaited chain. Anything fire-and-forget escapes the scope.
- **Forgetting to restart the worker after a code change.** BullMQ workers
  do not auto-reload. Use `nodemon` / `tsx --watch` during development.
- **Not handling job failures.** Without `attempts` / `backoff` in the
  producer's `options`, BullMQ retries once. Configure explicitly.

---

## See also

- `service/QUEUES.md` — full BullMQ wiring on the producer side
- [Multi-tenant queries](./multi-tenant.md) — ALS context restoration in
  workers
- BullMQ docs — `Worker`, `QueueEvents`, `attempts`, `backoff`
