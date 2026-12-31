import { describe, expect, it } from "vitest";
import { applyQuotesToHoldings, holdingsFromSchwabAccount } from "./holdings";

const account = { hashValue: "hash-a", label: "Account: ••••••••", accountNumber: "10004821" };

describe("Schwab holdings parser", () => {
  it("reads cash, signed quantity, and market value from an account payload", () => {
    const parsed = holdingsFromSchwabAccount(
      {
        securitiesAccount: {
          type: "MARGIN",
          currentBalances: { cashBalance: 2500.5, liquidationValue: 12500.5 },
          positions: [
            {
              longQuantity: 10,
              shortQuantity: 0,
              marketValue: 5000,
              instrument: { symbol: "spy", assetType: "COLLECTIVE_INVESTMENT", description: "SPDR S&P 500" },
            },
            {
              longQuantity: 0,
              shortQuantity: 2,
              marketValue: -400,
              instrument: { symbol: "TSLA", assetType: "EQUITY" },
            },
          ],
        },
      },
      account,
    );
    expect(parsed?.cash).toBe(2500.5);
    expect(parsed?.holdings).toHaveLength(2);
    expect(parsed?.holdings[0]).toMatchObject({
      symbol: "SPY",
      quantity: 10,
      marketValue: 5000,
      accountHash: "hash-a",
    });
    expect(parsed?.holdings[1]).toMatchObject({ symbol: "TSLA", quantity: -2, marketValue: -400 });
  });

  it("derives cash from liquidation value when cashBalance is missing", () => {
    const parsed = holdingsFromSchwabAccount(
      {
        securitiesAccount: {
          currentBalances: { liquidationValue: 10_000 },
          positions: [{ longQuantity: 4, shortQuantity: 0, marketValue: 8_000, instrument: { symbol: "VOO" } }],
        },
      },
      account,
    );
    expect(parsed?.cash).toBe(2_000);
  });

  it("fills a missing market value from a quote", () => {
    const filled = applyQuotesToHoldings(
      [
        {
          symbol: "QQQ",
          description: null,
          assetType: "COLLECTIVE_INVESTMENT",
          quantity: 3,
          marketValue: 0,
          accountHash: "hash-a",
          accountLabel: "••••4821",
        },
      ],
      { QQQ: 500 },
    );
    expect(filled[0]?.marketValue).toBe(1500);
  });
});
