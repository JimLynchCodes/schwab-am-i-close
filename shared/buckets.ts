/**
 * Allocation buckets and ticker-to-category mapping.
 *
 * Source: Froth City Research, "Index Funds", November 27, 2026.
 * https://froth-city.netlify.app/reports/index-funds/
 *
 * Tickers inside a category are alternative ways to hold that same position.
 * Holding more than one of them still counts as that one category.
 *
 * Edit the weights or ticker lists here. Conservative Growth and Aggressive
 * Growth must each sum to 100.
 */

import type { BucketId, CategoryDef, KnownCategoryId, TargetWeights } from "./types";

export const REPORT_URL = "https://froth-city.netlify.app/reports/index-funds/";
export const REPORT_TITLE = "Froth City Index Funds";
export const REPORT_DATE = "November 27, 2026";

export const CATEGORIES: readonly CategoryDef[] = [
  { id: "sp500", name: "S&P 500", tickers: ["SPY", "VOO", "SPYM", "RSP"] },
  { id: "nasdaq", name: "Nasdaq 100 / tech", tickers: ["QQQ", "QQQM", "VGT"] },
  { id: "cyber", name: "Cybersecurity", tickers: ["HACK", "IHAK", "WCBR", "BUG"] },
  { id: "semis", name: "Semiconductors", tickers: ["SOXX", "SMH"] },
  { id: "memory", name: "High Bandwidth RAM / Korea", tickers: ["DRAM", "KMEM", "EWY"] },
  { id: "mag", name: "Magnificent 6/7", tickers: ["SIX", "MAGS"] },
  { id: "healthcare", name: "Healthcare", tickers: ["XLV"] },
  { id: "finance", name: "Finance", tickers: ["XLF"] },
  { id: "industrials", name: "Industrials", tickers: ["XLI"] },
  { id: "energy", name: "Energy", tickers: ["XLE"] },
  { id: "gold", name: "Gold", tickers: ["AAAU"] },
  { id: "bonds", name: "Short-term US bonds", tickers: ["SGOV"] },
  { id: "world", name: "Rest of the world", tickers: ["VXUS", "VEA"] },
];

export const CATEGORY_IDS: readonly KnownCategoryId[] = CATEGORIES.map((category) => category.id as KnownCategoryId);

export const CONSERVATIVE_WEIGHTS: TargetWeights = {
  sp500: 17,
  nasdaq: 3,
  cyber: 4,
  semis: 2,
  memory: 2,
  mag: 1,
  healthcare: 9,
  finance: 8,
  industrials: 5,
  energy: 3,
  gold: 8,
  bonds: 26,
  world: 12,
};

export const AGGRESSIVE_WEIGHTS: TargetWeights = {
  sp500: 6,
  nasdaq: 15,
  cyber: 12,
  semis: 13,
  memory: 12,
  mag: 8,
  healthcare: 5,
  finance: 5,
  industrials: 4,
  energy: 3,
  gold: 5,
  bonds: 3,
  world: 9,
};

export const BUCKETS: Record<
  Exclude<BucketId, "custom">,
  { id: Exclude<BucketId, "custom">; name: string; weights: TargetWeights }
> = {
  conservative: { id: "conservative", name: "Conservative Growth", weights: CONSERVATIVE_WEIGHTS },
  aggressive: { id: "aggressive", name: "Aggressive Growth", weights: AGGRESSIVE_WEIGHTS },
};

export const CUSTOM_BUCKET_NAME = "Custom";

export const SHORTS_SLEEVE = { id: "shorts" as const, name: "Shorts" };
export const OTHER_SLEEVE = { id: "other" as const, name: "Other / unmapped" };
export const CASH_SLEEVE = { id: "cash" as const, name: "Cash" };

const TICKER_TO_CATEGORY = new Map<string, KnownCategoryId>();
for (const category of CATEGORIES) {
  for (const ticker of category.tickers) {
    TICKER_TO_CATEGORY.set(ticker.toUpperCase(), category.id as KnownCategoryId);
  }
}

export function categoryById(id: KnownCategoryId): CategoryDef {
  const found = CATEGORIES.find((category) => category.id === id);
  if (!found) throw new Error(`Unknown category ${id}`);
  return found;
}

export function mapTickerToCategory(symbol: string): KnownCategoryId | null {
  const key = normalizeSymbol(symbol);
  if (!key) return null;
  return TICKER_TO_CATEGORY.get(key) ?? null;
}

export function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\s+/g, "");
}

export function emptyWeights(): TargetWeights {
  const weights: TargetWeights = {};
  for (const id of CATEGORY_IDS) weights[id] = 0;
  return weights;
}

export function cloneWeights(weights: TargetWeights): TargetWeights {
  const next = emptyWeights();
  for (const id of CATEGORY_IDS) {
    const value = weights[id];
    next[id] = typeof value === "number" && Number.isFinite(value) ? value : 0;
  }
  return next;
}

export function weightsSum(weights: TargetWeights): number {
  return CATEGORY_IDS.reduce((sum, id) => sum + (Number.isFinite(weights[id]) ? weights[id]! : 0), 0);
}

export function presetWeights(bucket: Exclude<BucketId, "custom">): TargetWeights {
  return cloneWeights(BUCKETS[bucket].weights);
}
