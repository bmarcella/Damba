# damba-v2

An **AI-friendly**, schema-driven Express framework. Declare your entities and
a service map once; Damba wires REST routes, validation, auth, docs, BullMQ
queues, and Socket.io around them. Its flat, greppable conventions — no DSL
magic — make every service easy for humans *and* AI coding agents to read,
generate, and review.

```
Schemas / Entities  →  Services  →  Routes  →  Docs
```

Damba ships:

- **Auto-generated CRUD** from any TypeORM entity, with opt-in `before` /
  `after` hooks.
- **Behaviors** — typed factory functions with first-class request context.
- **Policies** — composable authorization steps with stable JSON error shapes.
- **Realtime** — Socket.io wrapped in the same tenant + correlation context
  as your HTTP routes.
- **Queues** — BullMQ producers + listeners sharing the request ALS context,
  with built-in tenant sharding.
- **Errors** — central `DambaError` hierarchy + standardized JSON responses.
- **Docs** — generated API + Extras pages out of the box.

---

## Quickstart

### 1. Define an entity

```ts
// entities/User.ts
import { Entity, PrimaryGeneratedColumn, Column } from "typeorm";

@Entity()
export class User {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column() name!: string;
  @Column({ unique: true }) email!: string;
}
```

### 2. Declare a service

```ts
// services/user/index.ts
import { createDambaService, type BehaviorOf, type DambaApi } from "damba-v2";
import { z } from "zod";
import { User } from "../../entities/User";

const CreateUserBody = z.object({
  name:  z.string().min(1),
  email: z.string().email(),
});

const createUser: BehaviorOf = (api?: DambaApi) => async (e) => {
  const body = e.in.body; // already validated + parsed by the Zod schema
  const saved = await api!.DSave(body);
  return e.out.status(201).json(saved);
};

export default createDambaService({
  service: { name: "user", entity: User },
  behaviors: {
    "POST@/users": {
      method: "POST",
      behavior: createUser,
      config: { validators: { body: CreateUserBody } },
    },
  },
});
```

### 3. Build your AppConfig + boot

```ts
// app.config.ts
import { defineAppConfig } from "damba-v2/config/defineAppConfig";
import type { DataSource } from "typeorm";

export const AppConfig = defineAppConfig<DataSource>({
  appName: "my-app",
  port: process.env.PORT ?? "3000",
  logRoute: true,
  version: 1,
  cors: corsConfig,
  path: { basic: "/api", docs: { api: "/api/docs/json" }, cicd: {} },
  json: { limit: "5mb", type: "application/json" },
  urlencoded: { limit: "5mb", extended: true },
  session: sessionConfig,
  call: { ...helperBlock, ...lifecycleBlock, ...docsHandlers, ...docsUi },
  socket: socketConfig,
});

// index.ts
import "reflect-metadata";
import Damba from "damba-v2";
import { initOrm } from "./db";
import userModule from "./services/user";
import { AppConfig } from "./app.config";

const db = await initOrm();
await Damba.start({
  modules: [userModule],
  AppConfig,
  db,
  googleAuth: oauth2Google,
  queue: { tenant: "x-tenant", correlation: "x-correlation-id" },
});
```

That's it. Visit `http://localhost:3000/api/docs` to see the generated API
documentation. The `.env` file is loaded automatically — no `dotenv` boilerplate
on your end.

---

## Inside a behavior

The `DambaApi` parameter is the framework's per-service toolkit:

```ts
const enableUser: BehaviorOf = (api?: DambaApi) => async (e) => {
  // Request data
  const id = e.in.params.id;

  // Repository helpers (typed against the service's entity)
  const user = await api!.DFindOneById();
  if (!user) throw new NotFoundError("user");

  // Cross-service extras (declared by other services)
  await e.in.extras.audit.log({ kind: "user.enabled", id });

  // Env vars (typed accessor, loads .env automatically)
  const smtpUser = api!.env.must("SMTP_USER");

  // Background work — inherits tenant + correlation from the request
  await api!.enqueue("welcome.email", { userId: user.id });

  return e.out.json(user);
};
```

See [`service/README.md`](./service/README.md) for the full `api` surface.

---

## Per-app handles (no globals)

Every `DambaApp` instance exposes its own state for tests and multi-instance
deployments:

```ts
const app = await Damba.start(params);

app.registry;     // ServiceRegistry — names of mounted services
app.sockets;      // SocketRegistry — addSocket / bindUser / bindRequest
app.repository;   // DambaRepository — per-app, keyed on the DataSource
app.database;     // { orm, dataSource }
app.appConfig;    // resolved IAppConfig

await app.shutdown({ timeoutMs: 10_000 });  // server + sockets + queues + DB
```

The static `Damba.start()` / `Damba.shutdown()` are sugar over a single
process-default instance. Use `new DambaApp(params)` directly for tests that
need isolation.

---

## Documentation

### Subsystem guides
| Topic | File |
|---|---|
| Services — `createDambaService`, behaviors, extras, CRUD | [`service/README.md`](./service/README.md) |
| Routes — `VERB@/path` keys, Zod validators, timeouts | [`route/README.md`](./route/README.md) |
| Policies — `applyPolicies`, `policyMiddleware`, composition | [`policies/README.md`](./policies/README.md) |
| Sockets — handshake, registry, request IDs | [`io/README.md`](./io/README.md) |
| Queues — BullMQ wiring, sharding, ALS context | [`service/QUEUES.md`](./service/QUEUES.md) |
| Database — `DambaRepository` API reference | [`dao/README.md`](./dao/README.md) |

### Recipes (copy-pasteable patterns)
- [Pagination](./docs/recipes/pagination.md) — `DGetPage` and `QBGetPage`
- [Soft delete](./docs/recipes/soft-delete.md) — `DSoftDelete` / `DRestore`
- [Multi-tenant queries](./docs/recipes/multi-tenant.md) — `getKeyPrefixStrict` everywhere
- [Socket room emit](./docs/recipes/socket-room-emit.md) — broadcasting to a tenant or room
- [BullMQ worker](./docs/recipes/bullmq-worker.md) — separate-process consumer that restores tenant context

### Reference & internals
- [`docs/plan/`](./docs/plan/) — phased roadmap to a 9/10 framework
- [`docs/internal/`](./docs/internal/) — strategy + decision logs

---

## Sub-path imports

Most consumers use the root export, but every subsystem has a stable sub-path:

```ts
import Damba, { defineAppConfig, type BehaviorOf, type DambaApi } from "damba-v2";

import { NotFoundError, ValidationError } from "damba-v2/errors";
import { DambaRepository } from "damba-v2/dao";
import { applyPolicies, type Policy } from "damba-v2/policies";
import { authorize } from "damba-v2/auth/AuthMiddleware";
import { runWithQueueContext, getKeyPrefix } from "damba-v2/service/QueuesBull";
import { SocketRegistry, emitToUser } from "damba-v2/io/RegistrySocket";
```

---

## Install

```bash
npm install damba-v2
```

Peer dependencies: `typeorm`, `bullmq`, `socket.io`, `ioredis`. The framework
bundles `express`, `cors`, `body-parser`, and `express-session` — you do not
need to install or thread them yourself.

---

## License

MIT
