import { describe, expect, it } from "vitest";
import { buildAllocationReport } from "./allocation";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import { gearedEtf, inverseTag, isLeveragedEtf } from "./gearedEtfs";
import type { Holding } from "./types";

function holding(symbol: string, quantity: number, marketValue: number, description: string): Holding {
  return {
    symbol,
    description,
    assetType: "COLLECTIVE_INVESTMENT",
    quantity,
    marketValue,
    accountHash: "a",
    accountLabel: "Account: ••••••••",
  };
}

describe("inverse and leveraged ETFs", () => {
  it("recognizes the verified owner examples and leaves SPCS unverified", () => {
    expect(gearedEtf(holding("ANSS", 1, 100, ""))).toMatchObject({ inverse: true, leverage: -1, underlying: "ANT" });
    expect(gearedEtf(holding("ORCS", 1, 100, ""))).toMatchObject({ inverse: true, leverage: -1, underlying: "ORCL" });
    expect(gearedEtf(holding("TSLS", 1, 100, ""))).toMatchObject({ inverse: true, leverage: -1, underlying: "TSLA" });
    expect(gearedEtf(holding("SPCS", 1, 100, "SpaceX shares"))).toBeNull();
  });

  it("puts a long inverse ETF in Shorts and counts its market value as short exposure", () => {
    const report = buildAllocationReport({
      holdings: [holding("SPY", 1, 10_000, "SPY"), holding("TSLS", 10, 1_500, "Direxion Daily TSLA Bear 1X ETF")],
      cash: 0,
      targets: CONSERVATIVE_WEIGHTS,
      overrides: { TSLS: "mag" },
    });
    expect(report.sleeves.find((row) => row.id === "shorts")?.holdings.map((item) => item.symbol)).toEqual(["TSLS"]);
    expect(report.longMarketValue).toBe(10_000);
    expect(report.shortMarketValue).toBe(-1_500);
    expect(report.effectiveShortExposure).toBe(-1_500);
    expect(report.totalValue).toBe(11_500);
    expect(inverseTag(holding("TSLS", 10, 1_500, ""))).toBe("Inverse ETF, -1x of TSLA");
  });

  it("maps a leveraged long ETF to its category and still flags it as leveraged", () => {
    const soxl = holding("SOXL", 2, 1_500, "Direxion Daily Semiconductor Bull 3X ETF");
    expect(isLeveragedEtf(soxl)).toBe(true);
    const report = buildAllocationReport({
      holdings: [soxl],
      cash: 0,
      targets: CONSERVATIVE_WEIGHTS,
      overrides: { SOXL: "other" },
    });
    expect(report.sleeves.find((row) => row.id === "other")?.holdings[0]?.symbol).toBe("SOXL");
    expect(isLeveragedEtf(report.sleeves.find((row) => row.id === "other")!.holdings[0]!)).toBe(true);
  });

  it("uses the description fallback when the ticker is not on the verified list", () => {
    expect(gearedEtf(holding("ZZZZ", 1, 100, "Example 2X Short Bear Daily ETF"))).toMatchObject({
      inverse: true,
      leveraged: true,
    });
    expect(gearedEtf(holding("SGOV", 1, 100, "iShares 0-3 Month Treasury Bond ETF"))).toBeNull();
  });
});
