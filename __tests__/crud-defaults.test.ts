import { describe, expect, it } from "vitest";
import {
  DefaultDCrudValues,
  EnabledDCrudValues,
} from "../service/ServiceConfig";

const ACTIONS = ["delete", "post", "get", "all", "patch", "put"] as const;

describe("CRUD defaults", () => {
  it.each(ACTIONS)("%s is disabled by default", (action) => {
    expect(DefaultDCrudValues[action].active).toBe(false);
  });

  it.each(ACTIONS)("%s is enabled in EnabledDCrudValues", (action) => {
    expect(EnabledDCrudValues[action].active).toBe(true);
  });

  it("starts with no middleware and no hooks", () => {
    for (const action of ACTIONS) {
      expect(EnabledDCrudValues[action].middlewares).toEqual([]);
      expect(EnabledDCrudValues[action].before).toEqual([]);
      expect(EnabledDCrudValues[action].after).toEqual([]);
    }
  });

  it("does not share state between the two presets", () => {
    expect(DefaultDCrudValues.get).not.toBe(EnabledDCrudValues.get);
    expect(DefaultDCrudValues.get.middlewares).not.toBe(
      EnabledDCrudValues.get.middlewares
    );
  });
});
