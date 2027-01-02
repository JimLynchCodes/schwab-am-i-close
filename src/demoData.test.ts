import { describe, expect, it } from "vitest";
import { combineAccountBooks, buildAllocationReport } from "../shared/allocation";
import { CONSERVATIVE_WEIGHTS } from "../shared/buckets";
import { demoBooks } from "./demoData";

describe("demo books", () => {
  it("builds a Conservative Growth report from the sample accounts", () => {
    const combined = combineAccountBooks(demoBooks);
    const report = buildAllocationReport({
      holdings: combined.holdings,
      cash: combined.cash,
      targets: CONSERVATIVE_WEIGHTS,
    });
    expect(report.totalValue).toBe(148_000);
    expect(report.shortMarketValue).toBe(-2_000);
    expect(report.otherValue).toBe(1_000);
    expect(report.cashValue).toBe(10_000);
    expect(report.sleeves.find((row) => row.id === "shorts")?.holdings.some((holding) => holding.symbol === "TSLA")).toBe(
      true,
    );
    expect(combined.openOrders).toHaveLength(2);
    expect(report.closenessScore).toBeGreaterThan(0);
    expect(report.closenessScore).toBeLessThan(100);
    expect(report.sleeves.find((row) => row.id === "semis")?.holdings.some((holding) => holding.symbol === "NVDA")).toBe(
      true,
    );
    expect(report.sleeves.find((row) => row.id === "mag")?.holdings.some((holding) => holding.symbol === "AAPL")).toBe(
      true,
    );
    expect(report.sleeves.some((row) => row.id === "other" && row.holdings.some((holding) => holding.symbol === "GME"))).toBe(
      true,
    );
  });
});
