/** Shared shapes for Schwab account snapshots and allocation math. */

export interface AccountSummary {
  hashValue: string;
  /** Masked account number, for example ••••1234. */
  label: string;
  type?: string | null;
  nickname?: string | null;
}

export interface Holding {
  symbol: string;
  description: string | null;
  assetType: string | null;
  /** Signed share or contract quantity. Short positions are negative. */
  quantity: number;
  /** Signed market value in dollars. Short positions are negative. */
  marketValue: number;
  accountHash: string;
  accountLabel: string;
}

export interface AccountHoldings {
  account: AccountSummary;
  cash: number;
  holdings: Holding[];
  /** Set when this account's positions request failed. Other accounts are still returned. */
  error: string | null;
}

export interface HoldingsSnapshot {
  accounts: AccountSummary[];
  books: AccountHoldings[];
  warnings: string[];
  fetchedAt: string;
}

export type CategoryId =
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

export type BucketId = "conservative" | "aggressive" | "custom";

export type SleeveId = CategoryId | "other" | "cash";

export interface CategoryDef {
  id: CategoryId;
  name: string;
  tickers: readonly string[];
}

export interface TargetWeights {
  [categoryId: string]: number;
}
