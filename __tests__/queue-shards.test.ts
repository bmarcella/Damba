import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_QUEUE_SHARDS,
  queueShardCount,
  shardForTenant,
} from "../service/QueuesBull";

const original = process.env["QUEUE_SHARDS"];
afterEach(() => {
  if (original === undefined) delete process.env["QUEUE_SHARDS"];
  else process.env["QUEUE_SHARDS"] = original;
});

describe("queueShardCount", () => {
  it("defaults to DEFAULT_QUEUE_SHARDS", () => {
    delete process.env["QUEUE_SHARDS"];
    expect(queueShardCount()).toBe(DEFAULT_QUEUE_SHARDS);
  });

  it("reads QUEUE_SHARDS", () => {
    process.env["QUEUE_SHARDS"] = "16";
    expect(queueShardCount()).toBe(16);
  });

  it.each(["", "abc", "0", "-4"])("falls back to the default for %j", (v) => {
    process.env["QUEUE_SHARDS"] = v;
    expect(queueShardCount()).toBe(DEFAULT_QUEUE_SHARDS);
  });
});

describe("shardForTenant", () => {
  it("is stable and within range", () => {
    const a = shardForTenant("tenant-a", 8);
    expect(a).toBe(shardForTenant("tenant-a", 8));
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(8);
  });
});
