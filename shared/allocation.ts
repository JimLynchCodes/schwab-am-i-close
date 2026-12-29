/**
 * Allocation math: map holdings into categories, measure drift, and suggest
 * dollar amounts to buy or sell. Suggestions only — this module never trades.
 *
 * Totals include mapped holdings, Other / unmapped, and cash. Percents are of
 * that combined total. Other and cash have a 0% target, so leftover cash or an
 * unmapped stock counts as drift away from the chosen bucket.
 */

import {
  CASH_SLEEVE,
  CATEGORIES,
  CATEGORY_IDS,
  OTHER_SLEEVE,
  cloneWeights,
  mapTickerToCategory,
  weightsSum,
} from "./buckets";
import type { CategoryId, Holding, SleeveId, TargetWeights } from "./types";

export const CUSTOM_SUM_TOLERANCE = 0.05;

export interface MappedLot {
  holding: Holding;
  categoryId: CategoryId | null;
}

export interface SleeveRow {
  id: SleeveId;
  name: string;
  tickers: readonly string[];
  currentValue: number;
  currentPct: number;
  targetPct: number;
  targetValue: number;
  /** Current percent minus target percent. Positive means overweight. */
  driftPct: number;
  /** Target value minus current value. Positive means buy, negative means sell. */
  rebalanceDollars: number;
  holdings: Holding[];
}

export interface AllocationReport {
  totalValue: number;
  mappedValue: number;
  otherValue: number;
  cashValue: number;
  /** 100 means every sleeve matches its target. 0 means the books are fully inverted. */
  closenessScore: number;
  /** Half the sum of absolute dollar drifts. The cash that would have to move. */
  dollarsToMove: number;
  sleeves: SleeveRow[];
}

export interface CustomValidation {
  ok: boolean;
  sum: number;
  errors: string[];
}

export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundPct(value: number): number {
  return Math.round(value * 100) / 100;
}

export function validateCustomWeights(weights: TargetWeights): CustomValidation {
  const errors: string[] = [];
  const cloned = cloneWeights(weights);
  for (const category of CATEGORIES) {
    const raw = weights[category.id];
    if (raw == null || !Number.isFinite(raw)) {
      errors.push(`${category.name} needs a number.`);
      continue;
    }
    if (raw < 0) errors.push(`${category.name} cannot be negative.`);
    if (raw > 100) errors.push(`${category.name} cannot be more than 100%.`);
  }
  const sum = roundPct(weightsSum(cloned));
  if (Math.abs(sum - 100) > CUSTOM_SUM_TOLERANCE) {
    errors.push(`Custom weights must sum to 100%. They currently sum to ${sum}%.`);
  }
  return { ok: errors.length === 0, sum, errors };
}

export function mapHoldings(holdings: readonly Holding[]): MappedLot[] {
  return holdings.map((holding) => ({
    holding,
    categoryId: mapTickerToCategory(holding.symbol),
  }));
}

export function combineAccountBooks(
  books: ReadonlyArray<{ cash: number; holdings: readonly Holding[]; error?: string | null }>,
): { cash: number; holdings: Holding[] } {
  const holdings: Holding[] = [];
  let cash = 0;
  for (const book of books) {
    if (book.error) continue;
    cash += book.cash;
    holdings.push(...book.holdings);
  }
  return { cash: roundCents(cash), holdings: mergeHoldingsBySymbol(holdings) };
}

/** Same ticker held in more than one selected account is one row with the values added. */
export function mergeHoldingsBySymbol(holdings: readonly Holding[]): Holding[] {
  const merged = new Map<string, Holding>();
  for (const holding of holdings) {
    const key = holding.symbol.trim().toUpperCase();
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...holding, symbol: key });
      continue;
    }
    existing.quantity += holding.quantity;
    existing.marketValue = roundCents(existing.marketValue + holding.marketValue);
    if (existing.accountHash !== holding.accountHash) {
      existing.accountHash = "combined";
      existing.accountLabel = "Combined";
    }
  }
  return [...merged.values()];
}

export function buildAllocationReport(input: {
  holdings: readonly Holding[];
  cash: number;
  targets: TargetWeights;
}): AllocationReport {
  const targets = cloneWeights(input.targets);
  const mapped = mapHoldings(input.holdings);
  const byCategory = new Map<CategoryId, Holding[]>();
  for (const id of CATEGORY_IDS) byCategory.set(id, []);
  const otherHoldings: Holding[] = [];

  for (const lot of mapped) {
    if (lot.categoryId) byCategory.get(lot.categoryId)!.push(lot.holding);
    else otherHoldings.push(lot.holding);
  }

  const categoryValues = new Map<CategoryId, number>();
  let mappedValue = 0;
  for (const id of CATEGORY_IDS) {
    const value = roundCents(sumValue(byCategory.get(id) ?? []));
    categoryValues.set(id, value);
    mappedValue += value;
  }
  mappedValue = roundCents(mappedValue);
  const otherValue = roundCents(sumValue(otherHoldings));
  const cashValue = roundCents(input.cash);
  const totalValue = roundCents(mappedValue + otherValue + cashValue);

  const sleeves: SleeveRow[] = CATEGORIES.map((category) =>
    sleeveRow({
      id: category.id,
      name: category.name,
      tickers: category.tickers,
      currentValue: categoryValues.get(category.id) ?? 0,
      targetPct: targets[category.id] ?? 0,
      totalValue,
      holdings: byCategory.get(category.id) ?? [],
    }),
  );

  sleeves.push(
    sleeveRow({
      id: OTHER_SLEEVE.id,
      name: OTHER_SLEEVE.name,
      tickers: [],
      currentValue: otherValue,
      targetPct: 0,
      totalValue,
      holdings: otherHoldings,
    }),
  );
  sleeves.push(
    sleeveRow({
      id: CASH_SLEEVE.id,
      name: CASH_SLEEVE.name,
      tickers: [],
      currentValue: cashValue,
      targetPct: 0,
      totalValue,
      holdings: [],
    }),
  );

  const absPct = sleeves.reduce((sum, row) => sum + Math.abs(row.driftPct), 0);
  const closenessScore = totalValue === 0 ? 0 : roundPct(Math.max(0, 100 - absPct / 2));
  const dollarsToMove = roundCents(sleeves.reduce((sum, row) => sum + Math.abs(row.rebalanceDollars), 0) / 2);

  return {
    totalValue,
    mappedValue,
    otherValue,
    cashValue,
    closenessScore,
    dollarsToMove,
    sleeves,
  };
}

function sleeveRow(input: {
  id: SleeveId;
  name: string;
  tickers: readonly string[];
  currentValue: number;
  targetPct: number;
  totalValue: number;
  holdings: Holding[];
}): SleeveRow {
  const currentPct = input.totalValue === 0 ? 0 : roundPct((input.currentValue / input.totalValue) * 100);
  const targetValue = roundCents((input.targetPct / 100) * input.totalValue);
  return {
    id: input.id,
    name: input.name,
    tickers: input.tickers,
    currentValue: input.currentValue,
    currentPct,
    targetPct: input.targetPct,
    targetValue,
    driftPct: roundPct(currentPct - input.targetPct),
    rebalanceDollars: roundCents(targetValue - input.currentValue),
    holdings: input.holdings,
  };
}

function sumValue(holdings: readonly Holding[]): number {
  return holdings.reduce((sum, holding) => sum + holding.marketValue, 0);
}
