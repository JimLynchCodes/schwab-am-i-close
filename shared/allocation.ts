/**
 * Allocation math: map holdings into categories, measure drift, and suggest
 * dollar amounts to buy or sell. Suggestions only — this module never trades.
 *
 * Totals include mapped holdings, Other / unmapped, and cash. Percents are of
 * that combined total. Other and cash have a 0% target, so leftover cash or an
 * unmapped stock counts as drift away from the chosen bucket.
 */

import { CASH_SLEEVE, CATEGORIES, OTHER_SLEEVE, cloneWeights, weightsSum } from "./buckets";
import { classifyHolding } from "./classify";
import type {
  CategoryDef,
  CategoryId,
  ClassificationOverrides,
  ClassificationSource,
  Holding,
  SleeveId,
  TargetWeights,
} from "./types";

export const CUSTOM_SUM_TOLERANCE = 0.05;

export interface MappedLot {
  holding: Holding;
  categoryId: CategoryId | null;
  source: ClassificationSource;
  automaticCategoryId: CategoryId | null;
  overridden: boolean;
}

export interface PositionRow {
  holding: Holding;
  name: string;
  netLiq: number;
  shareOfCategoryPct: number;
  shareOfPortfolioPct: number;
  targetNetLiq: number;
  amountOverUnder: number;
  percentOverUnder: number;
  source: ClassificationSource;
  automaticCategoryId: CategoryId | null;
  overridden: boolean;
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
  positions: PositionRow[];
  netLiq: number;
  targetNetLiq: number;
  amountOverUnder: number;
  percentOverUnder: number;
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
    if (raw === 0) errors.push(`${category.name} needs a positive integer percent.`);
    if (!Number.isInteger(raw)) errors.push(`${category.name} must be a positive integer.`);
    if (raw > 100) errors.push(`${category.name} cannot be more than 100%.`);
  }
  const sum = roundPct(weightsSum(cloned));
  if (Math.abs(sum - 100) > CUSTOM_SUM_TOLERANCE) {
    errors.push(`Custom weights must sum to 100%. They currently sum to ${sum}%.`);
  }
  return { ok: errors.length === 0, sum, errors };
}

export function mapHoldings(
  holdings: readonly Holding[],
  categories: readonly CategoryDef[] = CATEGORIES,
  overrides: ClassificationOverrides = {},
): MappedLot[] {
  return holdings.map((holding) => {
    const classified = classifyHolding(holding, categories, overrides);
    return {
      holding,
      categoryId: classified.categoryId,
      source: classified.source,
      automaticCategoryId: classified.automaticCategoryId,
      overridden: classified.overridden,
    };
  });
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
    existing.sector = existing.sector ?? holding.sector;
    existing.industry = existing.industry ?? holding.industry;
  }
  return [...merged.values()];
}

export function buildAllocationReport(input: {
  holdings: readonly Holding[];
  cash: number;
  targets: TargetWeights;
  categories?: readonly CategoryDef[];
  overrides?: ClassificationOverrides;
}): AllocationReport {
  const categories = input.categories ?? CATEGORIES;
  const targets = input.targets;
  const mapped = mapHoldings(input.holdings, categories, input.overrides ?? {});
  const byCategory = new Map<CategoryId, MappedLot[]>();
  for (const category of categories) byCategory.set(category.id, []);
  const otherLots: MappedLot[] = [];

  for (const lot of mapped) {
    if (lot.categoryId && byCategory.has(lot.categoryId)) byCategory.get(lot.categoryId)!.push(lot);
    else otherLots.push(lot);
  }
  const otherHoldings = otherLots.map((lot) => lot.holding);

  const categoryValues = new Map<CategoryId, number>();
  let mappedValue = 0;
  for (const category of categories) {
    const value = roundCents(sumValue((byCategory.get(category.id) ?? []).map((lot) => lot.holding)));
    categoryValues.set(category.id, value);
    mappedValue += value;
  }
  mappedValue = roundCents(mappedValue);
  const otherValue = roundCents(sumValue(otherHoldings));
  const cashValue = roundCents(input.cash);
  const totalValue = roundCents(mappedValue + otherValue + cashValue);

  const sleeves: SleeveRow[] = categories.map((category) =>
    sleeveRow({
      id: category.id,
      name: category.name,
      tickers: category.tickers,
      currentValue: categoryValues.get(category.id) ?? 0,
      targetPct: targets[category.id] ?? 0,
      totalValue,
      holdings: (byCategory.get(category.id) ?? []).map((lot) => lot.holding),
      lots: byCategory.get(category.id) ?? [],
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
      lots: otherLots,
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
      lots: [],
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
  lots: MappedLot[];
}): SleeveRow {
  const currentPct = input.totalValue === 0 ? 0 : roundPct((input.currentValue / input.totalValue) * 100);
  const targetValue = roundCents((input.targetPct / 100) * input.totalValue);
  const amountOverUnder = roundCents(input.currentValue - targetValue);
  const positions = input.lots.map((lot) =>
    positionRow(lot, input.currentValue, targetValue, input.targetPct, input.totalValue),
  );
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
    positions,
    netLiq: input.currentValue,
    targetNetLiq: targetValue,
    amountOverUnder,
    percentOverUnder: roundPct(currentPct - input.targetPct),
  };
}

function positionRow(
  lot: MappedLot,
  categoryValue: number,
  categoryTarget: number,
  categoryTargetPct: number,
  totalValue: number,
): PositionRow {
  const netLiq = lot.holding.marketValue;
  const shareOfCategoryPct = categoryValue === 0 ? 0 : roundPct((netLiq / categoryValue) * 100);
  const shareOfPortfolioPct = totalValue === 0 ? 0 : roundPct((netLiq / totalValue) * 100);
  const targetNetLiq = categoryValue === 0 ? 0 : roundCents(categoryTarget * (netLiq / categoryValue));
  return {
    holding: lot.holding,
    name: lot.holding.symbol,
    netLiq,
    shareOfCategoryPct,
    shareOfPortfolioPct,
    targetNetLiq,
    amountOverUnder: roundCents(netLiq - targetNetLiq),
    percentOverUnder: roundPct(shareOfPortfolioPct - (categoryTargetPct * shareOfCategoryPct) / 100),
    source: lot.source,
    automaticCategoryId: lot.automaticCategoryId,
    overridden: lot.overridden,
  };
}

function sumValue(holdings: readonly Holding[]): number {
  return holdings.reduce((sum, holding) => sum + holding.marketValue, 0);
}
