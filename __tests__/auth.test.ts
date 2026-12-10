import { describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import {
  GenTokenJwt,
  authorize,
  getTokenFromHeader,
  getTokenInfo,
} from "../auth/AuthMiddleware";
import { authorizeSocket } from "../auth/SocketAuthMiddleware";

const KEY = "unit-test-key";

function makeEvent(authorization?: string) {
  const res: any = { statusCode: 0, body: undefined };
  res.status = (c: number) => {
    res.statusCode = c;
    return res;
  };
  res.send = (b: any) => {
    res.body = b;
    return res;
  };
  const req: any = { headers: authorization ? { authorization } : {} };
  return { in: req, out: res, go: vi.fn() } as any;
}

const bearer = (payload: any, key = KEY, opts: any = {}) =>
  `Bearer local|${jwt.sign(payload, key, opts)}`;

describe("token helpers", () => {
  it("reads the token from the Authorization header", () => {
    expect(getTokenFromHeader({ headers: { authorization: "Bearer abc" } })).toBe("abc");
    expect(getTokenFromHeader({ headers: {} })).toBeNull();
  });

  it("splits strategy and token", () => {
    expect(getTokenInfo("local|abc")).toEqual(["local", "abc"]);
  });
});

describe("GenTokenJwt", () => {
  it("defaults to a 31-day lifetime (seconds, not milliseconds)", () => {
    const token = GenTokenJwt(jwt, { id: 1 }, KEY);
    const { iat, exp } = jwt.decode(token) as any;
    expect(exp - iat).toBe(3600 * 24 * 31);
  });

  it("accepts an explicit number of seconds", () => {
    const { iat, exp } = jwt.decode(GenTokenJwt(jwt, {}, KEY, 120)) as any;
    expect(exp - iat).toBe(120);
  });

  it("accepts a string with a unit", () => {
    const { iat, exp } = jwt.decode(GenTokenJwt(jwt, {}, KEY, "2h")) as any;
    expect(exp - iat).toBe(7200);
  });
});

describe("authorize (HTTP)", () => {
  it("throws at setup when jwt is missing", () => {
    expect(() => authorize(KEY, undefined)).toThrow();
  });

  it("rejects a request without a token (401)", async () => {
    const e = makeEvent();
    await authorize(KEY, jwt)(e);
    expect(e.out.statusCode).toBe(401);
    expect(e.go).not.toHaveBeenCalled();
  });

  it("rejects a malformed token (401)", async () => {
    const e = makeEvent("Bearer garbage");
    await authorize(KEY, jwt)(e);
    expect(e.out.statusCode).toBe(401);
  });

  it("rejects a token signed with another key (401)", async () => {
    const e = makeEvent(bearer({ authority: ["admin"] }, "other-key"));
    await authorize(KEY, jwt)(e);
    expect(e.out.statusCode).toBe(401);
    expect(e.go).not.toHaveBeenCalled();
  });

  it("rejects an expired token with 401", async () => {
    const e = makeEvent(bearer({ authority: [] }, KEY, { expiresIn: -10 }));
    await authorize(KEY, jwt)(e);
    expect(e.out.statusCode).toBe(401);
  });

  it("accepts a valid token and exposes its payload", async () => {
    const e = makeEvent(bearer({ id: 7 }));
    await authorize(KEY, jwt)(e);
    expect(e.go).toHaveBeenCalledOnce();
    expect(e.in.payload.id).toBe(7);
  });

  it("enforces roles: allowed", async () => {
    const e = makeEvent(bearer({ authority: ["admin"] }));
    await authorize(KEY, jwt, ["admin", "owner"])(e);
    expect(e.go).toHaveBeenCalledOnce();
  });

  it("enforces roles: forbidden (403)", async () => {
    const e = makeEvent(bearer({ authority: ["user"] }));
    await authorize(KEY, jwt, ["admin"])(e);
    expect(e.out.statusCode).toBe(403);
    expect(e.go).not.toHaveBeenCalled();
  });
});

describe("authorizeSocket", () => {
  const socketWith = (token?: string) =>
    ({ data: { token } }) as any;

  it("returns undefined without a token", async () => {
    expect(await authorizeSocket(KEY, jwt)(socketWith())).toBeUndefined();
  });

  it("returns undefined for a token signed with another key", async () => {
    const t = `local|${jwt.sign({}, "other")}`;
    expect(await authorizeSocket(KEY, jwt)(socketWith(t))).toBeUndefined();
  });

  it("returns the socket and sets data.user for a valid token", async () => {
    const t = `local|${jwt.sign({ id: 3, authority: ["admin"] }, KEY)}`;
    const s = socketWith(t);
    expect(await authorizeSocket(KEY, jwt, ["admin"])(s)).toBe(s);
    expect(s.data.user.id).toBe(3);
  });

  it("rejects a valid token lacking the role", async () => {
    const t = `local|${jwt.sign({ authority: ["user"] }, KEY)}`;
    expect(await authorizeSocket(KEY, jwt, ["admin"])(socketWith(t))).toBeUndefined();
  });
});
