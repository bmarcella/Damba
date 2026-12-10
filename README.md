<div align="center">

# Damba Framework

**A schema-driven Express framework to build secure, scalable APIs with AI.**

[![npm](https://img.shields.io/npm/v/damba-v2.svg)](https://www.npmjs.com/package/damba-v2)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-339933.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/types-included-3178C6.svg)](https://www.typescriptlang.org)

</div>

Declare your entities and a service map once. Damba wires REST routes,
validation, authentication, API documentation, background queues and realtime
events around them. Conventions are flat and explicit, with no hidden DSL, so
every service is easy to read, review and generate, by people and by coding
agents alike.

```
Schemas / Entities  →  Services  →  Routes  →  Docs
```

## Why Damba

|                          |                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| **Auto-generated CRUD**  | Routes for any TypeORM entity, with opt-in `before` / `after` hooks.                                |
| **Typed behaviors**      | Factory functions with first-class request context and Zod-validated input.                         |
| **Composable policies**  | Authorization steps with stable, machine-readable JSON errors.                                      |
| **Realtime**             | Socket.io running inside the same tenant and correlation context as HTTP.                           |
| **Queues**               | BullMQ producers and listeners sharing the request context, with built-in tenant sharding.          |
| **Consistent errors**    | A central `DambaError` hierarchy and standardized JSON responses.                                   |
| **Living documentation** | API and Extras pages generated from the same declarations as your routes.                           |
| **No global state**      | Per-app registries, repository and sockets: isolated instances for tests and multi-app deployments. |

## Why "AI-friendly"

A coding agent (or a new teammate) works best when the code is explicit,
predictable and easy to search. Damba is designed around that, with concrete
choices rather than a slogan:

| Principle | What it looks like in Damba |
|---|---|
| **One declaration, one place** | A service lists its routes, validation and extras in a single object. Routes, validation and API docs are all generated from it, so an agent edits one spot instead of keeping three in sync. |
| **Greppable routes** | Every route is a plain string key such as `"POST@/users"`. Searching for it finds every place that registers it. No decorators, no string-built paths, no hidden routing table. |
| **No DSL magic** | Behaviors are ordinary async functions `(api) => async (e) => ...`. There is nothing to learn beyond TypeScript and Express. |
| **One event object** | Handlers receive a single `e` (`e.in`, `e.out`, `e.go`) instead of `(req, res, next)`, so every behavior has the same shape and is easy to generate and review. |
| **Typed, validated input** | Zod schemas declared next to the route validate body, params and query. The input the handler sees is already parsed, so generated code does not need defensive checks. |
| **Stable error shapes** | Errors come from a small `DambaError` hierarchy and are answered as `{ ok: false, code, message }`. An agent can raise `NotFoundError` without inventing a response format. |
| **Typed environment access** | `api.env.must("KEY")` and friends replace scattered `process.env.X!` reads, and every variable Damba itself uses is [documented in one table](#environment-variables). |
| **No hidden global state** | Registries, repository and sockets belong to the app instance, so code is easier to reason about and to test in isolation. |
| **Copy-pasteable guidance** | Each subsystem has a short README, and [`docs/recipes/`](./docs/recipes/) holds ready patterns (pagination, soft delete, multi-tenant queries, sockets, workers). |
| **A guide for agents** | [`CLAUDE.md`](./CLAUDE.md) summarizes commands, architecture and gotchas for AI coding tools working in this repository. |

None of this replaces review: generated code still needs tests and a security
check (see [Production readiness](#production-readiness)). The goal is that an
agent gets the structure right the first time, and that a human can verify it
quickly.

## Requirements

- Node.js 18 or later
- Peer dependencies: `typeorm`, `bullmq`, `ioredis`, `socket.io`, `reflect-metadata` (and `pg` if you use PostgreSQL)

Damba bundles `express`, `cors`, `body-parser` and `express-session`; you do not install or wire them yourself.

## Installation

```bash
npm install damba-v2 typeorm reflect-metadata bullmq ioredis socket.io
```

---

## Production readiness

Damba is built for teams that want to ship secure, scalable APIs, and it is
still maturing (2.0 is in active development). Here is where it stands.

**Available today**

- Authorization through composable policies, with stable JSON error shapes
- Zod validation on request bodies and parameters
- Tenant and correlation context shared by HTTP, Socket.io and BullMQ jobs
- Tenant sharding for queues, and a per-app (non-global) registry for isolated instances
- Graceful shutdown covering the HTTP server, sockets, queues and database

**In progress**

- A security guide (hardening checklist, recommended middleware, secret handling)
- Broader automated test coverage
- Published benchmarks and load-testing guidance

Review your own security and capacity requirements before going to production,
and please [report any issue](https://github.com/bmarcella/Damba/issues) you find.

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
  name: z.string().min(1),
  email: z.string().email(),
});

const createUser: BehaviorOf = (api?: DambaApi) => async (e) => {
  const body = e.in.body; // already validated + parsed by the Zod schema
  const saved = await api!.DSave(body);
  return e.out.status(201).json(saved);
};

export default createDambaService({
  service: { name: "users", entity: User }, // mounted at /users
  behaviors: {
    "POST@/": {              // POST /api/users
      method: "POST",
      behavior: createUser,
      config: { validators: { body: CreateUserBody } },
    },
  },
});
```

### 3. Group services into a module

A **module** is a named bundle of services. `Damba.start` takes a list of
modules, so this is the object you hand to the framework (a service on its own
is not enough).

```ts
// modules/user.ts
import type { IModule } from "damba-v2";
import userService from "../services/user";

export const userModule: IModule = {
  name: "user",
  services: userService, // what createDambaService returned
};
```

- `services` is a map **mount path → service**. `createDambaService` already
  returns that map, keyed by the service name, so you can pass it as is. A
  service named `"users"` is mounted at `/users`, and with
  `path.basic = "/api"` its routes live under `/api/users`.
- To group several services, merge their maps:
  `services: { ...userService, ...billingService }`.
- To protect every route of a service, put the middleware on the service
  itself: `service: { name: "admin", middlewares: [requireAuth] }`. (The
  `middleware` field of a module is declared in the type but is not applied by
  the router today.)
- You can use as many modules as you want: `modules: [userModule, adminModule]`.

### 4. Connect the database

`initOrm` is **your** function: it returns the `Database` object (`{ orm, dataSource }`)
that Damba needs. `DambaTypeOrm` builds the TypeORM `DataSource` from the `DB_*`
variables in your `.env`, retries the connection at startup, and closes it on shutdown.

```ts
// db.ts
import "reflect-metadata";
import { DataSource } from "typeorm";
import { DambaTypeOrm } from "damba-v2/dao/DambaDb";
import type { DBEnv } from "damba-v2/dao/IDb";
import type { Database } from "damba-v2/config/IAppConfig";
import { User } from "./entities/User";

// Register every entity of your app here.
export const DBEntities = [User];

let instance: Database<any> | null = null;
let initPromise: Promise<Database<any>> | null = null;

// Connection settings come from the environment:
// DB_TYPE, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME
export const initOrm = async <DS = DataSource>(
  env: DBEnv = process.env as DBEnv
): Promise<Database<DS>> => {
  if (instance) return instance as Database<DS>;

  // Memoized: concurrent callers share one connection attempt.
  if (!initPromise) {
    initPromise = (async (): Promise<Database<any>> => {
      const orm = DambaTypeOrm.get(DataSource, env, DBEntities, {
        retries: 8, // connection attempts at startup
        retryDelayMs: 1000, // grows with each attempt
        log: console.log,
      });

      const dataSource = (await orm.init()) as DataSource;
      orm.enableProcessSignalHandlers(); // close the DB on SIGINT / SIGTERM

      instance = { orm, dataSource };
      return instance;
    })();
  }

  return initPromise as Promise<Database<DS>>;
};
```

```ini
# .env
DB_TYPE=postgres
DB_HOST=localhost
DB_PORT=5432
DB_USER=app
DB_PASSWORD=secret
DB_NAME=app
SESSION_SECRET=change-me
```

### 5. Build your AppConfig

`AppConfig` describes the HTTP side of your app. This is the smallest complete
configuration:

```ts
// app.config.ts
import { defineAppConfig } from "damba-v2/config/defineAppConfig";
import type { DataSource } from "typeorm";

export const AppConfig = defineAppConfig<DataSource>({
  appName: "my-app",
  port: process.env.PORT ?? "3000",
  logRoute: true,
  version: 1,
  path: { basic: "/api", docs: {}, cicd: {} }, // all routes are mounted under /api
  json: { limit: "5mb", type: "application/json" },
  urlencoded: { limit: "5mb", extended: true },
  session: {
    name: "sid",
    secret: process.env.SESSION_SECRET!,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 86_400_000,
    },
  },
  call: {
    // Runs on every request: exposes cross-service extras as `e.in.extras`.
    helper: (extras) => (req, _res, next) => {
      req.extras = extras;
      next();
    },
    // The server only starts listening when `launch` is defined.
    launch: () => console.log("my-app is listening"),
    shutdown: ({ name }) => console.log(`${name} stopped`),
  },
});
```

Optional blocks (`cors`, `socket`, `authorization`, `processes`, doc handlers)
are described in the [subsystem guides](#documentation).

### 6. Boot

```ts
// index.ts
import "reflect-metadata";
import Damba from "damba-v2";
import { initOrm } from "./db";
import { userModule } from "./modules/user";
import { AppConfig } from "./app.config";

const db = await initOrm();

await Damba.start({
  modules: [userModule],
  AppConfig,
  db,
});
```

Visit `http://localhost:3000/api/docs` to see the generated API documentation.
The `.env` file is loaded automatically, no `dotenv` boilerplate needed.

Using the same `AppConfig`, you can also let Damba create the connection for
you by setting `databaseConfig: { initOrm }` in the config instead of passing
`db` to `Damba.start`.

---

## Environment variables

Damba loads your `.env` file automatically (variables already set in the
environment, Docker or CI take precedence). Read them from your own code with
`api.env` (`get`, `getOr`, `must`, `bool`, `int`, `all`).

**Required when you use the feature**

| Variable | Used by | Notes |
|---|---|---|
| `DB_TYPE` | `DambaTypeOrm` | TypeORM driver, for example `postgres`, `mysql` |
| `DB_HOST` | `DambaTypeOrm` | Database host |
| `DB_PORT` | `DambaTypeOrm` | Must be numeric |
| `DB_USER` | `DambaTypeOrm` | Database user |
| `DB_PASSWORD` | `DambaTypeOrm` | Database password |
| `DB_NAME` | `DambaTypeOrm` | Database name |

All six are mandatory: a missing or empty value throws `Missing required env var: <NAME>` at startup.
They are read from the environment, not from the `env` object you pass to `DambaTypeOrm.get`.

**Only for Google sign-in** (read by `DambaGoogleAuth` from the object you give it, usually `process.env`)

| Variable | Notes |
|---|---|
| `GOOGLE_CLIENT_ID` | OAuth client id |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Recommended for the Google popup flow |

**Optional**

| Variable | Default | Effect |
|---|---|---|
| `NODE_ENV` | unset | `production` turns off the default documentation UIs (`/api/docs`, `/extras/docs`), sets TypeORM `synchronize` to `false`, and silences registry warnings |
| `QUEUE_SHARDS` | `3` | Number of shards per queue (positive integer). Listeners and `enqueue` read the same value; if you run producers and workers as separate processes, give both the same one |
| `DAMBA_QUIET` | unset | `true` silences the service-registry warning (outside production) |
| `APP_NAME` | `Damba API` | Title of the default welcome page |
| `APP_VERSION` | `2` | Version shown on the default welcome page |

**Not read by Damba, but used in the examples**

`PORT` and `SESSION_SECRET` are plain values you pass in `AppConfig`; use any
names you like. Redis has no variable either: you give BullMQ a
`redisConnectionFactory` (see [`service/QUEUES.md`](./service/QUEUES.md)).

A minimal `.env`:

```ini
NODE_ENV=development
DB_TYPE=postgres
DB_HOST=localhost
DB_PORT=5432
DB_USER=app
DB_PASSWORD=secret
DB_NAME=app
SESSION_SECRET=change-me
```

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

app.registry; // ServiceRegistry — names of mounted services
app.sockets; // SocketRegistry — addSocket / bindUser / bindRequest
app.repository; // DambaRepository — per-app, keyed on the DataSource
app.database; // { orm, dataSource }
app.appConfig; // resolved IAppConfig

await app.shutdown({ timeoutMs: 10_000 }); // server + sockets + queues + DB
```

The static `Damba.start()` / `Damba.shutdown()` are sugar over a single
process-default instance. Use `new DambaApp(params)` directly for tests that
need isolation.

---

## Documentation

### Subsystem guides

| Topic                                                       | File                                         |
| ----------------------------------------------------------- | -------------------------------------------- |
| Services — `createDambaService`, behaviors, extras, CRUD    | [`service/README.md`](./service/README.md)   |
| Routes — `VERB@/path` keys, Zod validators, timeouts        | [`route/README.md`](./route/README.md)       |
| Policies — `applyPolicies`, `policyMiddleware`, composition | [`policies/README.md`](./policies/README.md) |
| Sockets — handshake, registry, request IDs                  | [`io/README.md`](./io/README.md)             |
| Queues — BullMQ wiring, sharding, ALS context               | [`service/QUEUES.md`](./service/QUEUES.md)   |
| Database — `DambaRepository` API reference                  | [`dao/README.md`](./dao/README.md)           |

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
import Damba, {
  defineAppConfig,
  type BehaviorOf,
  type DambaApi,
} from "damba-v2";

import { NotFoundError, ValidationError } from "damba-v2/errors";
import { DambaRepository } from "damba-v2/dao";
import { applyPolicies, type Policy } from "damba-v2/policies";
import { authorize } from "damba-v2/auth/AuthMiddleware";
import { runWithQueueContext, getKeyPrefix } from "damba-v2/service/QueuesBull";
import { SocketRegistry, emitToUser } from "damba-v2/io/RegistrySocket";
```

---

## Contributing

Issues and pull requests are welcome at
[github.com/bmarcella/Damba](https://github.com/bmarcella/Damba). Before
opening a PR, run `npm run check` (typecheck, formatting and tests).

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
Copyright 2026 NeuroBit Corp. See [NOTICE](./NOTICE).
