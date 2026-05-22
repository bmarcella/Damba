import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dambaEnv } from "../config/env";

const KEY = "__DAMBA_ENV_TEST_KEY__";

let originalValue: string | undefined;

beforeEach(() => {
  originalValue = process.env[KEY];
  delete process.env[KEY];
});

afterEach(() => {
  if (originalValue === undefined) delete process.env[KEY];
  else process.env[KEY] = originalValue;
});

describe("dambaEnv.get", () => {
  it("returns undefined when var is not set", () => {
    expect(dambaEnv.get(KEY)).toBeUndefined();
  });

  it("returns the value when set", () => {
    process.env[KEY] = "hello";
    expect(dambaEnv.get(KEY)).toBe("hello");
  });
});

describe("dambaEnv.getOr", () => {
  it("returns the fallback when var is not set", () => {
    expect(dambaEnv.getOr(KEY, "fallback")).toBe("fallback");
  });

  it("returns the value when set, ignoring fallback", () => {
    process.env[KEY] = "real";
    expect(dambaEnv.getOr(KEY, "fallback")).toBe("real");
  });
});

describe("dambaEnv.must", () => {
  it("returns the value when set", () => {
    process.env[KEY] = "secret";
    expect(dambaEnv.must(KEY)).toBe("secret");
  });

  it("trims surrounding whitespace", () => {
    process.env[KEY] = "  spaced  ";
    expect(dambaEnv.must(KEY)).toBe("spaced");
  });

  it("throws when var is not set", () => {
    expect(() => dambaEnv.must(KEY)).toThrow(/Missing required env var/);
  });

  it("throws on empty / whitespace-only values", () => {
    process.env[KEY] = "   ";
    expect(() => dambaEnv.must(KEY)).toThrow(/Missing required env var/);
  });

  it("uses fallback when var is missing", () => {
    expect(dambaEnv.must(KEY, "default")).toBe("default");
  });
});

describe("dambaEnv.bool", () => {
  it.each(["true", "TRUE", "1", "yes", "YES"])(
    "parses %s as true",
    (value) => {
      process.env[KEY] = value;
      expect(dambaEnv.bool(KEY)).toBe(true);
    },
  );

  it.each(["false", "0", "no", "off", "anything else"])(
    "parses %s as false",
    (value) => {
      process.env[KEY] = value;
      expect(dambaEnv.bool(KEY)).toBe(false);
    },
  );

  it("falls back to false by default when unset", () => {
    expect(dambaEnv.bool(KEY)).toBe(false);
  });

  it("uses the supplied fallback when unset", () => {
    expect(dambaEnv.bool(KEY, true)).toBe(true);
  });
});

describe("dambaEnv.int", () => {
  it("parses a valid integer string", () => {
    process.env[KEY] = "42";
    expect(dambaEnv.int(KEY)).toBe(42);
  });

  it("returns the fallback when var is not set", () => {
    expect(dambaEnv.int(KEY, 100)).toBe(100);
  });

  it("returns the fallback when value is not parseable", () => {
    process.env[KEY] = "not-a-number";
    expect(dambaEnv.int(KEY, 7)).toBe(7);
  });

  it("returns NaN when missing without fallback", () => {
    expect(Number.isNaN(dambaEnv.int(KEY))).toBe(true);
  });
});

describe("dambaEnv.all", () => {
  it("snapshots process.env into a readable object", () => {
    process.env[KEY] = "snap";
    const all = dambaEnv.all();
    expect(all[KEY]).toBe("snap");
  });

  it("returns a copy — mutating the result does not affect process.env", () => {
    process.env[KEY] = "original";
    const snap = dambaEnv.all() as Record<string, string | undefined>;
    snap[KEY] = "mutated";
    expect(process.env[KEY]).toBe("original");
  });
});
