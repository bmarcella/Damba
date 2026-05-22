import { afterEach, describe, expect, it } from "vitest";
import { ServiceRegistry } from "../service/ServiceRegistry";
import { SocketRegistry } from "../io/RegistrySocket";
import { DambaRepository } from "../dao";

afterEach(() => {
  ServiceRegistry.reset();
  SocketRegistry.reset();
});

describe("ServiceRegistry", () => {
  it("instantiates cleanly with empty services map", () => {
    const r = new ServiceRegistry();
    expect(r.all()).toEqual({});
  });

  it("populate / all roundtrips", () => {
    const r = new ServiceRegistry();
    r.populate("user");
    r.populate("billing");
    expect(Object.keys(r.all())).toEqual(["user", "billing"]);
  });

  it("clear empties the services map", () => {
    const r = new ServiceRegistry();
    r.populate("user");
    r.clear();
    expect(r.all()).toEqual({});
  });

  it("static _init returns the same process-default across calls", () => {
    const a = ServiceRegistry._init();
    const b = ServiceRegistry._init();
    expect(a).toBe(b);
  });

  it("static reset rebuilds the default singleton on next _init", () => {
    const a = ServiceRegistry._init();
    a.populate("alpha");
    ServiceRegistry.reset();
    const b = ServiceRegistry._init();
    expect(b).not.toBe(a);
    expect(b.all()).toEqual({});
  });

  it("new ServiceRegistry() instances are isolated from the default", () => {
    const def = ServiceRegistry._init();
    def.populate("from-default");
    const fresh = new ServiceRegistry();
    expect(fresh.all()).toEqual({});
    expect(def.all()).toHaveProperty("from-default");
  });
});

describe("SocketRegistry", () => {
  it("instance methods do not bleed into the default", () => {
    const def = SocketRegistry.default();
    const fresh = new SocketRegistry();

    const fakeSocketA = { emit: () => {} } as any;
    const fakeSocketB = { emit: () => {} } as any;

    fresh.bindUser(fakeSocketA, "u-1");
    def.bindUser(fakeSocketB, "u-2");

    expect(fresh.socketsForUser("u-1")?.has(fakeSocketA)).toBe(true);
    expect(fresh.socketsForUser("u-2")).toBeUndefined();
    expect(def.socketsForUser("u-2")?.has(fakeSocketB)).toBe(true);
    expect(def.socketsForUser("u-1")).toBeUndefined();
  });

  it("static methods forward to the default", () => {
    const fakeSocket = { emit: () => {} } as any;
    SocketRegistry.bindUser(fakeSocket, "u-static");
    expect(SocketRegistry.socketsForUser("u-static")?.has(fakeSocket)).toBe(true);
    expect(
      SocketRegistry.default().socketsForUser("u-static")?.has(fakeSocket),
    ).toBe(true);
  });

  it("removeSocket clears request and user bindings", () => {
    const r = new SocketRegistry();
    const fakeSocket = { emit: () => {} } as any;
    r.addSocket(fakeSocket);
    r.bindUser(fakeSocket, "u-1");
    r.bindRequest(fakeSocket, "req-1");

    expect(r.stats()).toMatchObject({ sockets: 1, userKeys: 1, requestKeys: 1 });

    r.removeSocket(fakeSocket);
    expect(r.stats()).toMatchObject({ sockets: 0, userKeys: 0, requestKeys: 0 });
  });

  it("static reset rebuilds the default singleton", () => {
    SocketRegistry.bindUser({ emit: () => {} } as any, "u-1");
    const before = SocketRegistry.default();
    SocketRegistry.reset();
    const after = SocketRegistry.default();
    expect(after).not.toBe(before);
    expect(after.socketsForUser("u-1")).toBeUndefined();
  });
});

describe("DambaRepository", () => {
  it("init(ds) returns a fresh instance per call", () => {
    const ds = { fake: "ds" } as any;
    const a = DambaRepository.init(ds);
    const b = DambaRepository.init(ds);
    expect(a).not.toBe(b);
  });

  it("getOrInit(ds) caches by DataSource object identity", () => {
    const ds1 = { name: "ds1" } as any;
    const ds2 = { name: "ds2" } as any;

    const a = DambaRepository.getOrInit(ds1);
    const b = DambaRepository.getOrInit(ds1);
    const c = DambaRepository.getOrInit(ds2);

    expect(a).toBe(b);            // same DS → same instance
    expect(a).not.toBe(c);        // different DS → different instance
  });
});
