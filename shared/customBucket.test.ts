import { describe, expect, it } from "vitest";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import {
  addKnownCategory,
  addNamedCategory,
  bucketFromDrafts,
  customBucketFromWeights,
  defaultCustomBucket,
  draftsFromBucket,
  mapTickerInCategories,
  parsePositiveInteger,
  readCustomBucket,
  removeCategory,
  serializeCustomBucket,
  validateCustomDrafts,
} from "./customBucket";
import { buildAllocationReport } from "./allocation";
import type { Holding } from "./types";

function holding(symbol: string, marketValue: number): Holding {
  return {
    symbol,
    description: symbol,
    assetType: "COLLECTIVE_INVESTMENT",
    quantity: 1,
    marketValue,
    accountHash: "acct",
    accountLabel: "••••0000",
  };
}

describe("positive integer percents", () => {
  it("accepts 1 through 100 and rejects everything else", () => {
    expect(parsePositiveInteger("1")).toBe(1);
    expect(parsePositiveInteger("17")).toBe(17);
    expect(parsePositiveInteger("100")).toBe(100);
    expect(parsePositiveInteger("0")).toBeNull();
    expect(parsePositiveInteger("01")).toBeNull();
    expect(parsePositiveInteger("17.5")).toBeNull();
    expect(parsePositiveInteger("-3")).toBeNull();
    expect(parsePositiveInteger("")).toBeNull();
    expect(parsePositiveInteger("abc")).toBeNull();
    expect(parsePositiveInteger("101")).toBeNull();
  });
});

describe("custom validation", () => {
  it("accepts the default Conservative Growth custom bucket", () => {
    const result = validateCustomDrafts(draftsFromBucket(defaultCustomBucket()));
    expect(result.ok).toBe(true);
    expect(result.sum).toBe(100);
  });

  it("rejects decimals, zero, negatives, and a sum other than 100", () => {
    const drafts = draftsFromBucket(defaultCustomBucket());
    drafts[0] = { ...drafts[0]!, percentRaw: "17.5" };
    expect(validateCustomDrafts(drafts).ok).toBe(false);

    const zero = draftsFromBucket(defaultCustomBucket());
    zero[0] = { ...zero[0]!, percentRaw: "0" };
    expect(validateCustomDrafts(zero).errors.some((error) => error.includes("positive integer"))).toBe(true);

    const short = draftsFromBucket(customBucketFromWeights({ ...CONSERVATIVE_WEIGHTS, bonds: 20 }));
    const shortResult = validateCustomDrafts(short);
    expect(shortResult.ok).toBe(false);
    expect(shortResult.errors.some((error) => error.includes("exactly 100%"))).toBe(true);
  });
});

describe("add and remove categories", () => {
  it("removes a known category and can add it back", () => {
    const start = draftsFromBucket(defaultCustomBucket());
    const withoutGold = removeCategory(start, "gold");
    expect(withoutGold.some((draft) => draft.id === "gold")).toBe(false);
    const restored = addKnownCategory(withoutGold, "gold");
    expect(restored.some((draft) => draft.id === "gold" && draft.tickers.includes("AAAU"))).toBe(true);
  });

  it("adds a custom-named category with its own tickers", () => {
    const start = draftsFromBucket(defaultCustomBucket());
    const added = addNamedCategory(start, "REITs", "VNQ, SCHH");
    expect(added.error).toBeNull();
    expect(added.drafts.at(-1)).toMatchObject({
      id: "custom:reits",
      name: "REITs",
      tickers: ["VNQ", "SCHH"],
    });
  });

  it("rejects a custom category with no tickers or a ticker already claimed", () => {
    const start = draftsFromBucket(defaultCustomBucket());
    expect(addNamedCategory(start, "Cash-like", "").error).toMatch(/ticker/);
    expect(addNamedCategory(start, "Also gold", "AAAU").error).toMatch(/AAAU/);
  });

  it("maps a removed known ticker to Other and a custom ticker to the new category", () => {
    const drafts = removeCategory(draftsFromBucket(defaultCustomBucket()), "healthcare");
    const withReits = addNamedCategory(drafts, "REITs", "VNQ").drafts;
    const bucket = bucketFromDrafts(
      withReits.map((draft) => ({
        ...draft,
        percentRaw: draft.id === "custom:reits" ? "9" : draft.percentRaw,
      })),
    );
    expect(mapTickerInCategories("XLV", bucket.categories)).toBeNull();
    expect(mapTickerInCategories("VNQ", bucket.categories)).toBe("custom:reits");

    const report = buildAllocationReport({
      holdings: [holding("XLV", 9_000), holding("VNQ", 9_000), holding("SPY", 82_000)],
      cash: 0,
      targets: Object.fromEntries(bucket.categories.map((category) => [category.id, category.targetPct])),
      categories: bucket.categories,
    });
    expect(report.sleeves.some((row) => row.id === "healthcare")).toBe(false);
    expect(report.sleeves.find((row) => row.id === "other")?.currentValue).toBe(9_000);
    expect(report.sleeves.find((row) => row.id === "custom:reits")?.currentValue).toBe(9_000);
  });
});

describe("custom bucket storage", () => {
  it("round-trips a versioned bucket and still reads the old weight map", () => {
    const saved = serializeCustomBucket(defaultCustomBucket());
    expect(readCustomBucket(saved, defaultCustomBucket()).categories).toHaveLength(13);
    const migrated = readCustomBucket(JSON.stringify(CONSERVATIVE_WEIGHTS), defaultCustomBucket());
    expect(migrated.categories.find((category) => category.id === "bonds")?.targetPct).toBe(26);
  });
});
