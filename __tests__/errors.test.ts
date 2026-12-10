import { describe, expect, it, vi } from "vitest";
import {
  BadRequestError,
  ConflictError,
  DambaError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  createErrorHandler,
  normalizeError,
} from "../errors";

function fakeRes() {
  const res: any = { headersSent: false, statusCode: 0, body: undefined };
  res.status = (c: number) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b: any) => {
    res.body = b;
    return res;
  };
  return res;
}

describe("DambaError hierarchy", () => {
  it.each([
    [new BadRequestError(), 400],
    [new ValidationError(), 400],
    [new UnauthorizedError(), 401],
    [new ForbiddenError(), 403],
    [new NotFoundError(), 404],
    [new ConflictError(), 409],
  ])("%o carries the right status code", (err, status) => {
    expect(err).toBeInstanceOf(DambaError);
    expect(err).toBeInstanceOf(Error);
    expect(err.statusCode).toBe(status);
  });
});

describe("normalizeError", () => {
  it("maps a DambaError to its status, code and message", () => {
    const { statusCode, body } = normalizeError(
      new ConflictError("duplicate", "DUP", { field: "email" })
    );
    expect(statusCode).toBe(409);
    expect(body).toMatchObject({
      ok: false,
      code: "DUP",
      message: "duplicate",
      details: { field: "email" },
    });
  });

  it("omits the stack unless asked", () => {
    expect(normalizeError(new NotFoundError()).body.stack).toBeUndefined();
    expect(normalizeError(new NotFoundError(), true).body.stack).toBeDefined();
  });

  it("keeps the message of a 4xx plain error", () => {
    const err: any = new Error("bad input");
    err.status = 422;
    const { statusCode, body } = normalizeError(err);
    expect(statusCode).toBe(422);
    expect(body.message).toBe("bad input");
  });

  it("hides the message of an unexpected 5xx error", () => {
    const { statusCode, body } = normalizeError(new Error("db password is x"));
    expect(statusCode).toBe(500);
    expect(body.message).toBe("Internal server error");
    expect(JSON.stringify(body)).not.toContain("db password");
  });

  it("handles non-Error throws", () => {
    expect(normalizeError({ weird: true }).statusCode).toBe(500);
    expect(normalizeError("boom").body.message).toBe("boom");
  });
});

describe("createErrorHandler", () => {
  it("answers with the normalized body and logs", () => {
    const logger = vi.fn();
    const res = fakeRes();
    createErrorHandler({ logger })(new NotFoundError("nope"), {}, res, vi.fn());
    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({ ok: false, message: "nope" });
    expect(logger).toHaveBeenCalledOnce();
  });

  it("delegates when headers were already sent", () => {
    const next = vi.fn();
    const res = fakeRes();
    res.headersSent = true;
    const err = new Error("late");
    createErrorHandler({ logger: vi.fn() })(err, {}, res, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.body).toBeUndefined();
  });

  it("survives a throwing onError hook", () => {
    const res = fakeRes();
    const handler = createErrorHandler({
      logger: vi.fn(),
      onError: () => {
        throw new Error("hook failed");
      },
    });
    expect(() => handler(new NotFoundError(), {}, res, vi.fn())).not.toThrow();
    expect(res.statusCode).toBe(404);
  });
});
