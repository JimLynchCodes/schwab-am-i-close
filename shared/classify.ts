/**
 * Classify a holding into a bucket category.
 *
 * Order:
 * 1. A local override for that symbol, if the chosen category is in the active bucket.
 * 2. The category ticker lists on the active bucket (SPY, VOO, custom tickers, …).
 * 3. The individual-stock ticker lists below.
 * 4. Sector / industry text, when Schwab actually sends those fields.
 * 5. Other / unmapped.
 *
 * NVDA rule: a standalone NVDA share maps to Semiconductors, with the other
 * chipmakers. Magnificent 6/7 is for MAGS, SIX, and the non-chip mega-caps
 * AAPL, MSFT, GOOGL, GOOG, AMZN, META, and TSLA. MAGS still counts as the
 * Mag 7 ETF even though NVDA is inside that fund.
 *
 * Edit STOCK_TICKERS to add names. Keep each ticker in only one list.
 */

import { CATEGORIES, normalizeSymbol } from "./buckets";
import { migrateOverrides } from "./categoryNames";
import { mapTickerInCategories } from "./customBucket";
import { longCategoryForGearedEtf } from "./gearedEtfs";
import type { CategoryDef, ClassificationOverrides, ClassificationSource, Holding, KnownCategoryId } from "./types";

export const STOCK_TICKERS: Record<KnownCategoryId, readonly string[]> = {
  sp500: [],
  nasdaq: ["NFLX", "ADBE", "CRM", "INTU", "CSCO"],
  cyber: ["CRWD", "PANW", "ZS", "FTNT", "OKTA", "S", "NET", "CHKP", "CYBR", "RPD", "TENB", "QLYS", "GEN"],
  semis: ["NVDA", "AMD", "AVGO", "TSM", "INTC", "QCOM", "AMAT", "LRCX", "KLAC", "ASML", "TXN", "ADI", "MRVL", "ARM", "NXPI", "ON"],
  memory: ["MU", "WDC", "STX"],
  mag: ["AAPL", "MSFT", "GOOGL", "GOOG", "AMZN", "META", "TSLA"],
  healthcare: ["UNH", "JNJ", "LLY", "ABBV", "MRK", "PFE", "TMO", "ABT", "DHR", "BMY", "AMGN", "GILD", "ISRG"],
  finance: ["JPM", "BAC", "WFC", "C", "GS", "MS", "BLK", "SCHW", "AXP", "V", "MA", "BRK.B", "BRKB", "BRK/B", "USB", "PNC"],
  industrials: ["CAT", "GE", "HON", "UNP", "UPS", "RTX", "BA", "DE", "LMT", "MMM", "ETN"],
  energy: ["XOM", "CVX", "COP", "SLB", "EOG", "MPC", "PSX", "OXY"],
  gold: ["GLD", "IAU", "SGOL", "BAR", "GLDM"],
  bonds: ["BIL", "TBIL", "SHV", "SCHO"],
  world: ["IXUS", "IEFA", "EFA", "EEM", "IEMG", "ACWX"],
};

const STOCK_TO_CATEGORY = new Map<string, KnownCategoryId>();
for (const category of CATEGORIES) {
  for (const ticker of STOCK_TICKERS[category.id as KnownCategoryId] ?? []) {
    STOCK_TO_CATEGORY.set(normalizeSymbol(ticker), category.id as KnownCategoryId);
  }
}

export interface Classification {
  categoryId: string | null;
  source: ClassificationSource;
  automaticCategoryId: string | null;
  overridden: boolean;
}

export function classifyHolding(
  holding: Holding,
  categories: readonly CategoryDef[],
  overrides: ClassificationOverrides = {},
): Classification {
  const symbol = normalizeSymbol(holding.symbol);
  const allowed = new Set(categories.map((category) => category.id));
  const automatic = automaticCategory(holding, categories);
  const override = overrides[symbol];
  if (override && (override === "other" || allowed.has(override))) {
    return {
      categoryId: override === "other" ? null : override,
      source: "override",
      automaticCategoryId: automatic.categoryId,
      overridden: true,
    };
  }
  return {
    categoryId: automatic.categoryId,
    source: automatic.source,
    automaticCategoryId: automatic.categoryId,
    overridden: false,
  };
}

export function automaticCategory(
  holding: Holding,
  categories: readonly CategoryDef[],
): Omit<Classification, "overridden" | "automaticCategoryId"> & { automaticCategoryId?: string | null } {
  const gearedCategory = longCategoryForGearedEtf(holding);
  if (gearedCategory && categories.some((category) => category.id === gearedCategory)) {
    return { categoryId: gearedCategory, source: "category-ticker", automaticCategoryId: gearedCategory };
  }
  const fromBucket = mapTickerInCategories(holding.symbol, categories);
  if (fromBucket) {
    return { categoryId: fromBucket, source: "category-ticker", automaticCategoryId: fromBucket };
  }
  const stock = STOCK_TO_CATEGORY.get(normalizeSymbol(holding.symbol));
  if (stock && categories.some((category) => category.id === stock)) {
    return { categoryId: stock, source: "stock-ticker", automaticCategoryId: stock };
  }
  const fromName = categoryFromCompanyName(holding);
  if (fromName && categories.some((category) => category.id === fromName)) {
    return { categoryId: fromName, source: "stock-ticker", automaticCategoryId: fromName };
  }
  const fromSector = categoryFromSector(holding);
  if (fromSector && categories.some((category) => category.id === fromSector)) {
    return { categoryId: fromSector, source: "sector", automaticCategoryId: fromSector };
  }
  return { categoryId: null, source: "unmapped", automaticCategoryId: null };
}

export function categoryFromSector(holding: Pick<Holding, "sector" | "industry" | "description">): KnownCategoryId | null {
  const text = [holding.industry, holding.sector, holding.description]
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .toLowerCase();
  if (!text) return null;
  if (/(semiconductor|chipmaker)/.test(text)) return "semis";
  if (/(cyber|information security|network security)/.test(text)) return "cyber";
  if (/(dram|nand|memory chip|high bandwidth)/.test(text)) return "memory";
  if (/\b(bank|banks|financial|insurance|capital markets)\b/.test(text)) return "finance";
  if (/(health care|healthcare|biotech|pharma|medical)/.test(text)) return "healthcare";
  if (/\bindustrial/.test(text)) return "industrials";
  if (/\benergy\b|\boil\b|\bgas\b/.test(text)) return "energy";
  if (/\bgold\b/.test(text) && !/miner|mining/.test(text)) return "gold";
  if (/(treasury|t-bill|short[- ]term bond)/.test(text)) return "bonds";
  return null;
}

function categoryFromCompanyName(holding: Holding): KnownCategoryId | null {
  const text = `${holding.symbol} ${holding.description ?? ""}`.toLowerCase();
  if (/sk hynix|hynix|samsung/.test(text)) return "memory";
  return null;
}

export function readOverrides(raw: string | null | undefined): ClassificationOverrides {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ClassificationOverrides = {};
    for (const [symbol, categoryId] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof categoryId === "string" && categoryId.trim()) out[normalizeSymbol(symbol)] = categoryId.trim();
    }
    return migrateOverrides(out);
  } catch {
    return {};
  }
}

export function serializeOverrides(overrides: ClassificationOverrides): string {
  return JSON.stringify(overrides);
}

export function setOverride(
  overrides: ClassificationOverrides,
  symbol: string,
  categoryId: string | null,
): ClassificationOverrides {
  const next = { ...overrides };
  const key = normalizeSymbol(symbol);
  if (!categoryId) delete next[key];
  else next[key] = categoryId;
  return next;
}
