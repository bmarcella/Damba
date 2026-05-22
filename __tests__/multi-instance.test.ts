import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { DambaApp } from "../index";
import { defineAppConfig } from "../config/defineAppConfig";
import { ServiceRegistry } from "../service/ServiceRegistry";
import { SocketRegistry } from "../io/RegistrySocket";

function minimalAppConfig(name: string) {
  return defineAppConfig({
    appName: name,
    port: "0", // never used — we don't call listen in tests
    logRoute: false,
    version: 1,
    path: {
      basic: "/api",
      docs: {},
      cicd: {},
    },
    json: { limit: "1mb", type: "application/json" },
    urlencoded: { limit: "1mb", extended: true },
    session: {
      name: `${name.toLowerCase()}-sid`,
      secret: "test-secret-do-not-use-in-prod",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        maxAge: 60_000,
      },
    },
    call: {
      helper: () => (_req, _res, next) => next(),
      shutdown: () => {
        // no-op
      },
    },
  });
}

function makeApp(name: string) {
  return new DambaApp({
    modules: [],
    AppConfig: minimalAppConfig(name),
    googleAuth: undefined,
    errorHandler: { includeStack: false },
  });
}

beforeEach(() => {
  ServiceRegistry.reset();
  SocketRegistry.reset();
});

afterEach(async () => {
  ServiceRegistry.reset();
  SocketRegistry.reset();
});

describe("multi-instance boot", () => {
  it("two DambaApp instances boot independently and each respond on their own Express app", async () => {
    const appA = makeApp("A");
    const appB = makeApp("B");

    // Each app has its own Express handle
    expect(appA.app).toBeDefined();
    expect(appB.app).toBeDefined();
    expect(appA.app).not.toBe(appB.app);

    // Both serve the framework's NOT_FOUND on unmatched routes
    const resA = await request(appA.app).get("/anywhere");
    const resB = await request(appB.app).get("/somewhere-else");

    expect(resA.status).toBe(404);
    expect(resA.body).toMatchObject({ ok: false, code: "NOT_FOUND" });

    expect(resB.status).toBe(404);
    expect(resB.body).toMatchObject({ ok: false, code: "NOT_FOUND" });

    await appA.shutdown();
    await appB.shutdown();
  });

  it("shutdown is idempotent — calling twice returns the same promise", async () => {
    const app = makeApp("idempotent");

    const first = app.shutdown();
    const second = app.shutdown();
    expect(second).toBe(first);

    await first;
  });

  it("appConfig + database fields are exposed on the instance", async () => {
    const app = makeApp("expose");
    expect(app.appConfig.appName).toBe("expose");
    expect(app.database).toBeUndefined(); // no DB wired in this test
    expect(app.repository).toBeUndefined();

    await app.shutdown();
  });

  it("two instances share the process-default ServiceRegistry (documented limitation)", async () => {
    const appA = makeApp("share-a");
    const appB = makeApp("share-b");

    // Phase 2A.1 retains the default singleton because services register at
    // module-load time, before any app exists. True per-app isolation is a
    // future re-architecture.
    expect(appA.registry).toBe(appB.registry);

    await appA.shutdown();
    await appB.shutdown();
  });
});
