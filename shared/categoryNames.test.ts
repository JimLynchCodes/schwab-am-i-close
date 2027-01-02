import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./buckets";
import { migrateCustomBucket, migrateOverrides, migrateTargetWeights } from "./categoryNames";
import { readOverrides } from "./classify";
import { readCustomBucket, defaultCustomBucket } from "./customBucket";

describe("memory category rename", () => {
  it("shows the new label and keeps the memory id, tickers, and weights", () => {
    const memory = CATEGORIES.find((category) => category.id === "memory");
    expect(memory?.name).toBe("AI Memory / South Korea");
    expect(memory?.tickers).toEqual(["DRAM", "KMEM", "EWY"]);
  });

  it("migrates a saved custom bucket that still uses the old label", () => {
    const saved = JSON.stringify({
      version: 2,
      categories: [
        {
          id: "memory",
          name: "High Bandwidth RAM / Korea",
          tickers: ["DRAM", "KMEM", "EWY"],
          targetPct: 7,
        },
        { id: "bonds", name: "Short-term US bonds", tickers: ["SGOV"], targetPct: 93 },
      ],
    });
    const bucket = readCustomBucket(saved, defaultCustomBucket());
    expect(bucket.categories.find((category) => category.id === "memory")).toMatchObject({
      name: "AI Memory / South Korea",
      targetPct: 7,
      tickers: ["DRAM", "KMEM", "EWY"],
    });
  });

  it("migrates targets and overrides that were keyed by the old name", () => {
    expect(migrateTargetWeights({ "High Bandwidth Memory / Korea": 12, bonds: 88 })).toEqual({
      memory: 12,
      bonds: 88,
    });
    expect(readOverrides(JSON.stringify({ MU: "High Bandwidth RAM / Korea", NVDA: "semis" }))).toEqual({
      MU: "memory",
      NVDA: "semis",
    });
    expect(migrateOverrides({ MU: "AI Memory / South Korea" })).toEqual({ MU: "memory" });
    expect(
      migrateCustomBucket({
        categories: [{ id: "High Bandwidth RAM / Korea", name: "High Bandwidth RAM / Korea", tickers: ["DRAM"], targetPct: 2 }],
      }).categories[0]?.id,
    ).toBe("memory");
  });
});
