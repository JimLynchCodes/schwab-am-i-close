import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./buckets";
import { classifyHolding, readOverrides, serializeOverrides, setOverride } from "./classify";
import { buildAllocationReport } from "./allocation";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import { nextSort, sortRows } from "./sort";
import type { Holding } from "./types";

function holding(symbol: string, extra: Partial<Holding> = {}): Holding {
  return {
    symbol,
    description: extra.description ?? symbol,
    assetType: extra.assetType ?? "EQUITY",
    sector: extra.sector ?? null,
    industry: extra.industry ?? null,
    quantity: 1,
    marketValue: extra.marketValue ?? 1000,
    accountHash: "acct",
    accountLabel: "••••0000",
  };
}

describe("classification", () => {
  it("maps chipmakers, memory names, mag names, cyber, and banks", () => {
    expect(classifyHolding(holding("NVDA"), CATEGORIES).categoryId).toBe("semis");
    expect(classifyHolding(holding("AMD"), CATEGORIES).categoryId).toBe("semis");
    expect(classifyHolding(holding("AVGO"), CATEGORIES).categoryId).toBe("semis");
    expect(classifyHolding(holding("TSM"), CATEGORIES).categoryId).toBe("semis");
    expect(classifyHolding(holding("MU"), CATEGORIES).categoryId).toBe("memory");
    expect(classifyHolding(holding("XYZ", { description: "SK Hynix Inc" }), CATEGORIES).categoryId).toBe("memory");
    expect(classifyHolding(holding("AAPL"), CATEGORIES).categoryId).toBe("mag");
    expect(classifyHolding(holding("TSLA"), CATEGORIES).categoryId).toBe("mag");
    expect(classifyHolding(holding("CRWD"), CATEGORIES).categoryId).toBe("cyber");
    expect(classifyHolding(holding("PANW"), CATEGORIES).categoryId).toBe("cyber");
    expect(classifyHolding(holding("JPM"), CATEGORIES).categoryId).toBe("finance");
    expect(classifyHolding(holding("GME"), CATEGORIES).categoryId).toBeNull();
  });

  it("uses sector or industry when Schwab sends it and the ticker is unknown", () => {
    expect(classifyHolding(holding("ZZZZ", { industry: "Semiconductors" }), CATEGORIES).categoryId).toBe("semis");
    expect(classifyHolding(holding("BANKX", { sector: "Financials", industry: "Banks" }), CATEGORIES).source).toBe(
      "sector",
    );
  });

  it("lets a local override win and can reset to automatic", () => {
    const overridden = classifyHolding(holding("NVDA"), CATEGORIES, { NVDA: "mag" });
    expect(overridden.categoryId).toBe("mag");
    expect(overridden.overridden).toBe(true);
    expect(overridden.automaticCategoryId).toBe("semis");
    const reset = setOverride({ NVDA: "mag" }, "NVDA", null);
    expect(classifyHolding(holding("NVDA"), CATEGORIES, reset).categoryId).toBe("semis");
    expect(readOverrides(serializeOverrides({ nvda: "cyber" })).NVDA).toBe("cyber");
  });

  it("puts an overridden holding into the chosen sleeve on the report", () => {
    const report = buildAllocationReport({
      holdings: [holding("NVDA", { marketValue: 10_000 }), holding("SPY", { marketValue: 90_000, assetType: "COLLECTIVE_INVESTMENT" })],
      cash: 0,
      targets: CONSERVATIVE_WEIGHTS,
      overrides: { NVDA: "mag" },
    });
    expect(report.sleeves.find((row) => row.id === "mag")?.netLiq).toBe(10_000);
    expect(report.sleeves.find((row) => row.id === "semis")?.netLiq).toBe(0);
    expect(report.sleeves.find((row) => row.id === "mag")?.positions[0]?.overridden).toBe(true);
  });
});

describe("sorting", () => {
  const rows = [
    { name: "S&P 500", netLiq: 20, targetNetLiq: 17, amountOverUnder: 3, percentOverUnder: 3 },
    { name: "Gold", netLiq: 5, targetNetLiq: 8, amountOverUnder: -3, percentOverUnder: -3 },
    { name: "Cash", netLiq: 10, targetNetLiq: 0, amountOverUnder: 10, percentOverUnder: 10 },
  ];

  it("sorts by net liq and name in both directions", () => {
    expect(sortRows(rows, "netLiq", "desc").map((row) => row.name)).toEqual(["S&P 500", "Cash", "Gold"]);
    expect(sortRows(rows, "name", "asc").map((row) => row.name)).toEqual(["Cash", "Gold", "S&P 500"]);
    expect(nextSort("netLiq", "desc", "netLiq")).toEqual({ key: "netLiq", dir: "asc" });
    expect(nextSort("netLiq", "desc", "name")).toEqual({ key: "name", dir: "asc" });
  });
});
