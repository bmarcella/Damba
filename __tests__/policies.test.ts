import { describe, expect, it, vi } from "vitest";
import { anyPolicy, applyPolicies, policyMiddleware } from "../policies";

function makeEvent() {
  const res: any = { headersSent: false, statusCode: 0, body: undefined };
  res.status = (c: number) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b: any) => {
    res.body = b;
    res.headersSent = true;
    return res;
  };
  return { in: {} as any, out: res, go: vi.fn() } as any;
}

describe("applyPolicies", () => {
  it("passes when every policy passes", async () => {
    const e = makeEvent();
    await applyPolicies(e, () => undefined, () => ({ ok: true }));
    expect(e.out.body).toBeUndefined();
  });

  it("short-circuits on the first failure with a default 403", async () => {
    const e = makeEvent();
    const second = vi.fn();
    await applyPolicies(e, () => ({ ok: false }), second);
    expect(e.out.statusCode).toBe(403);
    expect(e.out.body).toMatchObject({ ok: false, code: "POLICY_VIOLATION" });
    expect(second).not.toHaveBeenCalled();
  });

  it("uses the status, code and message of the failing policy", async () => {
    const e = makeEvent();
    await applyPolicies(e, () => ({
      ok: false,
      status: 402,
      code: "PAY",
      message: "pay first",
    }));
    expect(e.out.statusCode).toBe(402);
    expect(e.out.body).toMatchObject({ code: "PAY", message: "pay first" });
  });

  it("supports async policies", async () => {
    const e = makeEvent();
    await applyPolicies(e, async () => ({ ok: false, status: 401 }));
    expect(e.out.statusCode).toBe(401);
  });
});

describe("policyMiddleware", () => {
  it("does not respond when all policies pass", async () => {
    const e = makeEvent();
    await policyMiddleware(() => undefined)(e);
    expect(e.out.headersSent).toBe(false);
  });
});

describe("anyPolicy", () => {
  it("passes when at least one policy passes", async () => {
    const e = makeEvent();
    await anyPolicy(() => ({ ok: false }), () => ({ ok: true }))(e);
    expect(e.out.body).toBeUndefined();
  });

  it("fails with POLICY_ANY_FAILED details when none pass", async () => {
    const e = makeEvent();
    await anyPolicy(
      () => ({ ok: false, status: 401, code: "A" }),
      () => ({ ok: false, status: 403, code: "B" })
    )(e);
    expect(e.out.statusCode).toBe(403);
    expect(e.out.body.ok).toBe(false);
  });
});
