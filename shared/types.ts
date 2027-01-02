/** Shared shapes for Schwab account snapshots and allocation math. */

export interface AccountSummary {
  hashValue: string;
  /** Full account number. The UI hides it behind a fixed dot mask until the user reveals it. */
  accountNumber: string;
  /** Non-digit label for logs and fallbacks. Never includes account-number digits. */
  label: string;
  type?: string | null;
  nickname?: string | null;
}

export interface Holding {
  symbol: string;
  description: string | null;
  assetType: string | null;
  /** Present only when Schwab sends a sector on the instrument. */
  sector?: string | null;
  /** Present only when Schwab sends an industry on the instrument. */
  industry?: string | null;
  /** Signed share or contract quantity. Short positions are negative. */
  quantity: number;
  /** Signed market value in dollars. Short positions are negative. */
  marketValue: number;
  accountHash: string;
  accountLabel: string;
}

export type ClassificationSource = "override" | "category-ticker" | "stock-ticker" | "sector" | "unmapped";

export type SortKey = "name" | "netLiq" | "targetNetLiq" | "amountOverUnder" | "percentOverUnder";
export type SortDir = "asc" | "desc";

export type ClassificationOverrides = Record<string, string>;

export interface OpenOrder {
  symbol: string;
  /** Shares or contracts still open. Uses remainingQuantity when Schwab sends it. */
  quantity: number;
  orderType: string;
  /** Limit or stop price. Null for market-style orders, which use the current quote. */
  price: number | null;
  accountHash: string;
}

export interface AccountHoldings {
  account: AccountSummary;
  cash: number;
  holdings: Holding[];
  /** Open orders for this account. Notional is computed separately and is not part of net liq. */
  openOrders: OpenOrder[];
  /** Set when this account's positions request failed. Other accounts are still returned. */
  error: string | null;
}

export interface HoldingsSnapshot {
  accounts: AccountSummary[];
  books: AccountHoldings[];
  warnings: string[];
  fetchedAt: string;
}

export type KnownCategoryId =
  | "sp500"
  | "nasdaq"
  | "cyber"
  | "semis"
  | "memory"
  | "mag"
  | "healthcare"
  | "finance"
  | "industrials"
  | "energy"
  | "gold"
  | "bonds"
  | "world";

/** Known report ids, or a custom-named id such as `custom:reits`. */
export type CategoryId = string;

export type BucketId = "conservative" | "aggressive" | "custom";

export type SleeveId = CategoryId | "shorts" | "other" | "cash";

export interface CategoryDef {
  id: CategoryId;
  name: string;
  tickers: readonly string[];
}

export interface TargetWeights {
  [categoryId: string]: number;
}

/** One sleeve in a saved or draft custom bucket. */
export interface CustomCategory {
  id: CategoryId;
  name: string;
  tickers: string[];
  /** Saved target. Drafts keep the raw input separately. */
  targetPct: number;
}

export interface CustomBucket {
  categories: CustomCategory[];
}

export interface CustomCategoryDraft {
  id: CategoryId;
  name: string;
  tickers: string[];
  percentRaw: string;
}
