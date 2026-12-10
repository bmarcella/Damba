import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DambaIOApp } from "../io/DambaIO";
import { SocketRegistry } from "../io/RegistrySocket";

function fakeIo() {
  const io: any = {
    connection: undefined as undefined | ((s: any) => Promise<void>),
    on(event: string, cb: any) {
      if (event === "connection") io.connection = cb;
    },
    engine: { on: () => {} },
  };
  return io;
}

function fakeSocket(auth: Record<string, any>) {
  return {
    id: "s1",
    handshake: { auth },
    data: {} as any,
    on: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  } as any;
}

const baseConfig = () => ({ launch: () => null, onConnect: vi.fn() }) as any;

beforeEach(() => SocketRegistry.reset());
afterEach(() => SocketRegistry.reset());

describe("socket identity", () => {
  it("ignores client-supplied userId / tenantId when no authenticate hook is set", async () => {
    const io = fakeIo();
    new DambaIOApp(io, baseConfig(), undefined).init({});
    const socket = fakeSocket({ userId: "victim", tenantId: "tenant-a" });

    await io.connection(socket);

    expect(socket.data.userId).toBeUndefined();
    expect(socket.data.tenantId).toBe("default");
    expect(SocketRegistry.socketsForUser("victim")).toBeUndefined();
  });

  it("takes identity only from authenticate()", async () => {
    const io = fakeIo();
    const config = {
      ...baseConfig(),
      authenticate: vi.fn(async () => ({ userId: "u1", tenantId: "t1" })),
    };
    new DambaIOApp(io, config, undefined).init({});
    const socket = fakeSocket({ userId: "spoofed", tenantId: "spoofed" });

    await io.connection(socket);

    expect(config.authenticate).toHaveBeenCalledWith(socket);
    expect(socket.data.userId).toBe("u1");
    expect(socket.data.tenantId).toBe("t1");
    expect(SocketRegistry.socketsForUser("u1")?.has(socket)).toBe(true);
    expect(SocketRegistry.socketsForUser("spoofed")).toBeUndefined();
  });

  it("disconnects when authenticate() rejects the client", async () => {
    const io = fakeIo();
    const config = { ...baseConfig(), authenticate: async () => undefined };
    new DambaIOApp(io, config, undefined).init({});
    const socket = fakeSocket({});

    await io.connection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
    expect(config.onConnect).not.toHaveBeenCalled();
  });

  it("disconnects when authenticate() throws", async () => {
    const io = fakeIo();
    const config = {
      ...baseConfig(),
      authenticate: async () => {
        throw new Error("bad token");
      },
    };
    new DambaIOApp(io, config, undefined).init({});
    const socket = fakeSocket({});

    await io.connection(socket);

    expect(socket.disconnect).toHaveBeenCalled();
  });
});
