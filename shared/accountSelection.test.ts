import { describe, expect, it } from "vitest";
import { buildAllocationReport, combineAccountBooks } from "./allocation";
import {
  booksForSelection,
  parseAccountSelection,
  selectAccount,
  selectAllAccounts,
  serializeAccountSelection,
  showingLabel,
} from "./accountSelection";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import type { AccountHoldings, AccountSummary } from "./types";

const brokerage: AccountSummary = {
  hashValue: "hash-brokerage",
  accountNumber: "10004821",
  label: "Account: ••••••••",
  nickname: "Brokerage",
};
const ira: AccountSummary = {
  hashValue: "hash-ira",
  accountNumber: "20009094",
  label: "Account: ••••••••",
  nickname: "Retirement",
};

function book(account: AccountSummary, cash: number, marketValue: number): AccountHoldings {
  return {
    account,
    cash,
    openOrders: [],
    error: null,
    holdings: [
      {
        symbol: "SPY",
        description: "SPY",
        assetType: "COLLECTIVE_INVESTMENT",
        quantity: 1,
        marketValue,
        accountHash: account.hashValue,
        accountLabel: account.label,
      },
    ],
  };
}

const books = [book(brokerage, 1_000, 9_000), book(ira, 2_000, 18_000)];

function totalFor(selection: "all" | string): number {
  const combined = combineAccountBooks(booksForSelection(books, selection));
  return buildAllocationReport({
    holdings: combined.holdings,
    cash: combined.cash,
    targets: CONSERVATIVE_WEIGHTS,
  }).totalValue;
}

describe("exclusive account selection", () => {
  it("replaces the selected account instead of adding the second one", () => {
    const first = selectAccount(brokerage.hashValue);
    const second = selectAccount(ira.hashValue);
    expect(first).toBe("hash-brokerage");
    expect(second).toBe("hash-ira");
    expect(selectAllAccounts()).toBe("all");
  });

  it("shows each account's own total, and All shows the sum", () => {
    expect(totalFor(selectAccount(brokerage.hashValue))).toBe(10_000);
    expect(totalFor(selectAccount(ira.hashValue))).toBe(20_000);
    expect(totalFor("all")).toBe(30_000);
  });

  it("keeps a live snapshot filtered to the current account", () => {
    const refreshed = [book(brokerage, 1_000, 9_500), book(ira, 2_000, 18_500)];
    const selected = booksForSelection(refreshed, selectAccount(ira.hashValue));
    expect(selected).toHaveLength(1);
    expect(selected[0]?.account.hashValue).toBe("hash-ira");
    expect(combineAccountBooks(selected).cash + combineAccountBooks(selected).holdings[0]!.marketValue).toBe(20_500);
  });

  it("does not treat two accounts with the same masked label as one account", () => {
    expect(brokerage.label).toBe(ira.label);
    expect(booksForSelection(books, brokerage.hashValue).map((item) => item.account.hashValue)).toEqual(["hash-brokerage"]);
  });

  it("reads a saved single account and treats an old two-account list as All", () => {
    expect(parseAccountSelection(null)).toBe("all");
    expect(parseAccountSelection(serializeAccountSelection("hash-ira"))).toBe("hash-ira");
    expect(parseAccountSelection('["hash-brokerage","hash-ira"]')).toBe("all");
    expect(showingLabel("all", [brokerage, ira])).toBe("Showing: All accounts");
    expect(showingLabel("hash-ira", [brokerage, ira])).toBe("Showing: Account •••••••• · Retirement");
  });
});
