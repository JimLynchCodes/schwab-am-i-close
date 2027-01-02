import { describe, expect, it } from "vitest";
import { buildAllocationReport, combineAccountBooks } from "./allocation";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import { holdingsFromSchwabAccount } from "./holdings";
import { openOrderNotional, openOrdersFromSchwab } from "./orders";
import { isShortPosition } from "./shorts";
import type { Holding } from "./types";

const account = { hashValue: "hash-a", label: "Account: ••••••••", accountNumber: "10004821" };

function holding(symbol: string, quantity: number, marketValue: number): Holding {
  return {
    symbol,
    description: symbol,
    assetType: "EQUITY",
    quantity,
    marketValue,
    accountHash: "hash-a",
    accountLabel: account.label,
  };
}

describe("short positions", () => {
  it("detects a short from negative quantity or negative market value", () => {
    expect(isShortPosition({ quantity: -2, marketValue: -400 })).toBe(true);
    expect(isShortPosition({ quantity: 2, marketValue: 400 })).toBe(false);
  });

  it("stores a Schwab short as a negative quantity and negative market value", () => {
    const parsed = holdingsFromSchwabAccount(
      {
        securitiesAccount: {
          currentBalances: { cashBalance: 1_000 },
          positions: [
            {
              longQuantity: 0,
              shortQuantity: 3,
              marketValue: 900,
              instrument: { symbol: "TSLA", assetType: "EQUITY" },
            },
          ],
        },
      },
      account,
    );
    expect(parsed?.holdings[0]).toMatchObject({ symbol: "TSLA", quantity: -3, marketValue: -900 });
  });

  it("puts a short in Shorts with a 0% target and keeps net liq equal to longs + cash - short liability", () => {
    const report = buildAllocationReport({
      holdings: [holding("SPY", 2, 10_000), holding("TSLA", -4, -2_000)],
      cash: 1_000,
      targets: CONSERVATIVE_WEIGHTS,
      overrides: { TSLA: "mag" },
    });
    const shorts = report.sleeves.find((row) => row.id === "shorts");
    expect(shorts?.holdings.map((item) => item.symbol)).toEqual(["TSLA"]);
    expect(shorts?.targetPct).toBe(0);
    expect(report.longMarketValue).toBe(10_000);
    expect(report.shortMarketValue).toBe(-2_000);
    expect(report.cashValue).toBe(1_000);
    expect(report.totalValue).toBe(9_000);
    expect(report.sleeves.find((row) => row.id === "mag")?.holdings).toEqual([]);
  });

  it("does not net a short into a long of the same symbol", () => {
    const combined = combineAccountBooks([
      { cash: 0, holdings: [holding("TSLA", 5, 1_000)], openOrders: [] },
      { cash: 0, holdings: [holding("TSLA", -2, -400)], openOrders: [] },
    ]);
    expect(combined.holdings).toHaveLength(2);
  });
});

describe("open order totals", () => {
  it("reads working orders and prices limit orders from the limit and market orders from the quote", () => {
    const orders = openOrdersFromSchwab(
      [
        {
          status: "WORKING",
          orderType: "LIMIT",
          price: 220,
          quantity: 4,
          remainingQuantity: 4,
          orderLegCollection: [{ quantity: 4, instrument: { symbol: "IWM" } }],
        },
        {
          status: "FILLED",
          orderType: "LIMIT",
          price: 10,
          quantity: 1,
          orderLegCollection: [{ quantity: 1, instrument: { symbol: "SPY" } }],
        },
        {
          status: "QUEUED",
          orderType: "MARKET",
          quantity: 2,
          remainingQuantity: 2,
          orderLegCollection: [{ quantity: 2, instrument: { symbol: "SPY" } }],
        },
      ],
      "hash-a",
    );
    expect(orders).toHaveLength(2);
    expect(openOrderNotional(orders, { SPY: 630 })).toBe(4 * 220 + 2 * 630);
  });
});
