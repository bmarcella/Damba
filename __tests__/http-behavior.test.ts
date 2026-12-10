import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { z } from "zod";
import { DambaApp } from "../index";
import { defineAppConfig } from "../config/defineAppConfig";
import { createDambaService } from "../service/DambaService";
import { ServiceRegistry } from "../service/ServiceRegistry";
import { SocketRegistry } from "../io/RegistrySocket";

function appConfig(extra: Record<string, any> = {}) {
  return defineAppConfig({
    appName: "http-test",
    port: "0",
    logRoute: false,
    version: 1,
    path: { basic: "/api", docs: {}, cicd: {} },
    json: { limit: "1mb", type: "application/json" },
    urlencoded: { limit: "1mb", extended: true },
    session: {
      name: "sid",
      secret: "test-secret-do-not-use-in-prod",
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: "lax", secure: false, maxAge: 60_000 },
    },
    call: { helper: () => (_req, _res, next) => next(), shutdown: () => {} },
    ...extra,
  });
}

beforeEach(() => {
  ServiceRegistry.reset();
  SocketRegistry.reset();
});
afterEach(() => {
  ServiceRegistry.reset();
  SocketRegistry.reset();
});

describe("route validation", () => {
  const Body = z.object({ name: z.string().min(1) });

  const makeApp = () => {
    const echo = createDambaService({
      service: { name: "echo" },
      behaviors: {
        "POST@/say": {
          method: "POST",
          behavior: () => async (e: any) => e.out.status(201).json(e.in.body),
          config: { validators: { body: Body } },
        },
      },
    } as any);
    return new DambaApp({
      modules: [{ name: "echo", services: echo }],
      AppConfig: appConfig(),
      errorHandler: { includeStack: false },
    });
  };

  it("accepts a valid body", async () => {
    const res = await request(makeApp().app)
      .post("/api/echo/say")
      .send({ name: "ada" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ name: "ada" });
  });

  it("rejects an invalid body with 400 and details", async () => {
    const res = await request(makeApp().app).post("/api/echo/say").send({ name: "" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("VALIDATION_ERROR");
    expect(res.body.where).toBe("body");
  });

  it("mounts a route at its own path, not under the verb name", async () => {
    const app = makeApp().app;
    const wrong = await request(app).post("/api/echo/POST").send({ name: "ada" });
    expect(wrong.status).toBe(404);
  });

  it("accepts behavior keys without the VERB@ prefix", async () => {
    const plain = createDambaService({
      service: { name: "plain" },
      behaviors: {
        "/ping": {
          method: "GET",
          behavior: () => async (e: any) => e.out.json({ pong: true }),
        },
      },
    } as any);
    const app = new DambaApp({
      modules: [{ name: "plain", services: plain }],
      AppConfig: appConfig(),
    });
    const res = await request(app.app).get("/api/plain/ping");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ pong: true });
  });

  it("answers unknown routes with the JSON 404 shape", async () => {
    const res = await request(makeApp().app).get("/api/nothing");
    expect(res.status).toBe(404);
    expect(res.body.ok).toBe(false);
  });
});

describe("CORS and headers", () => {
  const app = () =>
    new DambaApp({
      modules: [],
      AppConfig: appConfig({
        cors: {
          allowedOrigins: ["https://ok.test"],
          corsOptions: {
            checkOrigin: (origin: any, cb: any) =>
              cb(null, origin === "https://ok.test"),
            credentials: true,
          },
        },
      }),
    });

  it("applies the checkOrigin allowlist: allowed origin", async () => {
    const res = await request(app().app)
      .get("/api/x")
      .set("Origin", "https://ok.test");
    expect(res.headers["access-control-allow-origin"]).toBe("https://ok.test");
  });

  it("applies the checkOrigin allowlist: other origin gets no CORS header", async () => {
    const res = await request(app().app)
      .get("/api/x")
      .set("Origin", "https://evil.test");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("does not advertise Express", async () => {
    const res = await request(app().app).get("/api/x");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
