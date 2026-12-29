import { describe, expect, it } from "vitest";
import {
  buildAllocationReport,
  combineAccountBooks,
  mapHoldings,
  validateCustomWeights,
} from "./allocation";
import {
  AGGRESSIVE_WEIGHTS,
  CATEGORY_IDS,
  CONSERVATIVE_WEIGHTS,
  mapTickerToCategory,
  presetWeights,
  weightsSum,
} from "./buckets";
import type { Holding, TargetWeights } from "./types";

function holding(symbol: string, marketValue: number, accountHash = "acct"): Holding {
  return {
    symbol,
    description: symbol,
    assetType: "COLLECTIVE_INVESTMENT",
    quantity: 1,
    marketValue,
    accountHash,
    accountLabel: "••••0000",
  };
}

describe("bucket config", () => {
  it("keeps Conservative Growth and Aggressive Growth at 100%", () => {
    expect(weightsSum(CONSERVATIVE_WEIGHTS)).toBe(100);
    expect(weightsSum(AGGRESSIVE_WEIGHTS)).toBe(100);
    expect(CATEGORY_IDS).toHaveLength(13);
  });

  it("maps every listed alternative ticker into the same category", () => {
    expect(mapTickerToCategory("spy")).toBe("sp500");
    expect(mapTickerToCategory("VOO")).toBe("sp500");
    expect(mapTickerToCategory("SPYM")).toBe("sp500");
    expect(mapTickerToCategory("RSP")).toBe("sp500");
    expect(mapTickerToCategory("QQQ")).toBe("nasdaq");
    expect(mapTickerToCategory("QQQM")).toBe("nasdaq");
    expect(mapTickerToCategory("VGT")).toBe("nasdaq");
    expect(mapTickerToCategory("HACK")).toBe("cyber");
    expect(mapTickerToCategory("DRAM")).toBe("memory");
    expect(mapTickerToCategory("EWY")).toBe("memory");
    expect(mapTickerToCategory("MAGS")).toBe("mag");
    expect(mapTickerToCategory("SGOV")).toBe("bonds");
    expect(mapTickerToCategory("VXUS")).toBe("world");
    expect(mapTickerToCategory("VEA")).toBe("world");
    expect(mapTickerToCategory("AAPL")).toBeNull();
  });
});

describe("mapping", () => {
  it("rolls alternative tickers into one category and leaves unknown symbols unmapped", () => {
    const lots = mapHoldings([holding("SPY", 1000), holding("VOO", 500), holding("AAPL", 250), holding("GME", 100)]);
    expect(lots.map((lot) => lot.categoryId)).toEqual(["sp500", "sp500", "mag", null]);
  });
});

describe("allocation report", () => {
  it("computes current percent, drift, and rebalance dollars against Conservative Growth", () => {
    const report = buildAllocationReport({
      holdings: [
        holding("SPY", 17_000),
        holding("SGOV", 26_000),
        holding("VXUS", 12_000),
        holding("XLV", 9_000),
        holding("XLF", 8_000),
        holding("AAAU", 8_000),
        holding("XLI", 5_000),
        holding("HACK", 4_000),
        holding("QQQ", 3_000),
        holding("XLE", 3_000),
        holding("SOXX", 2_000),
        holding("DRAM", 2_000),
        holding("MAGS", 1_000),
      ],
      cash: 0,
      targets: CONSERVATIVE_WEIGHTS,
    });
    expect(report.totalValue).toBe(100_000);
    expect(report.closenessScore).toBe(100);
    expect(report.dollarsToMove).toBe(0);
    const sp500 = report.sleeves.find((row) => row.id === "sp500");
    expect(sp500?.currentPct).toBe(17);
    expect(sp500?.driftPct).toBe(0);
    expect(sp500?.rebalanceDollars).toBe(0);
  });

  it("treats cash and unmapped holdings as 0% targets and includes them in the total", () => {
    const report = buildAllocationReport({
      holdings: [holding("SPY", 50_000), holding("GME", 25_000)],
      cash: 25_000,
      targets: { ...presetWeights("conservative"), sp500: 100, nasdaq: 0, cyber: 0, semis: 0, memory: 0, mag: 0, healthcare: 0, finance: 0, industrials: 0, energy: 0, gold: 0, bonds: 0, world: 0 },
    });
    expect(report.totalValue).toBe(100_000);
    expect(report.otherValue).toBe(25_000);
    expect(report.cashValue).toBe(25_000);
    const other = report.sleeves.find((row) => row.id === "other");
    const cash = report.sleeves.find((row) => row.id === "cash");
    const sp500 = report.sleeves.find((row) => row.id === "sp500");
    expect(sp500?.currentPct).toBe(50);
    expect(sp500?.targetPct).toBe(100);
    expect(sp500?.rebalanceDollars).toBe(50_000);
    expect(other?.currentPct).toBe(25);
    expect(other?.targetPct).toBe(0);
    expect(other?.rebalanceDollars).toBe(-25_000);
    expect(cash?.rebalanceDollars).toBe(-25_000);
    expect(report.closenessScore).toBe(50);
    expect(report.dollarsToMove).toBe(50_000);
  });

  it("suggests buys and sells that sum to about zero", () => {
    const report = buildAllocationReport({
      holdings: [holding("QQQ", 40_000), holding("SMH", 20_000), holding("TSLA", 10_000)],
      cash: 30_000,
      targets: AGGRESSIVE_WEIGHTS,
    });
    const net = report.sleeves.reduce((sum, row) => sum + row.rebalanceDollars, 0);
    expect(Math.abs(net)).toBeLessThan(0.05);
    const nasdaq = report.sleeves.find((row) => row.id === "nasdaq");
    expect(nasdaq?.currentPct).toBe(40);
    expect(nasdaq?.driftPct).toBe(25);
    expect(nasdaq?.rebalanceDollars).toBeLessThan(0);
  });

  it("combines selected accounts and skips a failed book", () => {
    const combined = combineAccountBooks([
      { cash: 1_000, holdings: [holding("SPY", 4_000, "a")] },
      { cash: 500, holdings: [holding("VOO", 2_000, "b")] },
      { cash: 9_999, holdings: [holding("QQQ", 9_999, "c")], error: "failed" },
    ]);
    expect(combined.cash).toBe(1_500);
    expect(combined.holdings.map((row) => row.symbol)).toEqual(["SPY", "VOO"]);
  });

  it("adds the same ticker across selected accounts", () => {
    const combined = combineAccountBooks([
      { cash: 0, holdings: [holding("XLV", 8_000, "a")] },
      { cash: 0, holdings: [holding("XLV", 2_000, "b")] },
    ]);
    expect(combined.holdings).toHaveLength(1);
    expect(combined.holdings[0]?.marketValue).toBe(10_000);
    expect(combined.holdings[0]?.accountLabel).toBe("Combined");
  });
});

describe("custom validation", () => {
  it("accepts weights that sum to 100", () => {
    const result = validateCustomWeights(CONSERVATIVE_WEIGHTS);
    expect(result.ok).toBe(true);
    expect(result.sum).toBe(100);
  });

  it("rejects a sum other than 100, negatives, and missing numbers", () => {
    const short = { ...CONSERVATIVE_WEIGHTS, bonds: 20 };
    expect(validateCustomWeights(short).ok).toBe(false);
    expect(validateCustomWeights(short).errors.some((error) => error.includes("sum to 100%"))).toBe(true);

    const negative = { ...CONSERVATIVE_WEIGHTS, gold: -1, bonds: 35 };
    expect(validateCustomWeights(negative).ok).toBe(false);
    expect(validateCustomWeights(negative).errors.some((error) => error.includes("cannot be negative"))).toBe(true);

    const missing = { ...CONSERVATIVE_WEIGHTS } as TargetWeights;
    delete missing.energy;
    expect(validateCustomWeights(missing).ok).toBe(false);
  });

  it("rejects zero and decimal weights", () => {
    expect(validateCustomWeights({ ...CONSERVATIVE_WEIGHTS, mag: 0, bonds: 27 }).ok).toBe(false);
    expect(validateCustomWeights({ ...CONSERVATIVE_WEIGHTS, mag: 1.5, bonds: 25.5 }).ok).toBe(false);
  });
});
