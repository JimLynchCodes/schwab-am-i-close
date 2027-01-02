/**
 * Custom bucket editing: add or remove categories, parse percents, validate.
 *
 * Known categories keep the Froth City ticker lists. A custom-named category
 * is allowed only when it brings its own ticker list, so holdings can map into
 * it the same way known categories do. A ticker may belong to only one
 * category in the custom bucket. Categories left out of the custom bucket send
 * their tickers to Other / unmapped.
 *
 * Percents must be positive integers (1–100). Zero is not allowed: remove the
 * category instead. The included percents must sum to exactly 100.
 */

import { CATEGORIES, CONSERVATIVE_WEIGHTS, categoryById, normalizeSymbol } from "./buckets";
import { migrateCustomBucket, migrateTargetWeights } from "./categoryNames";
import type {
  CategoryDef,
  CustomBucket,
  CustomCategory,
  CustomCategoryDraft,
  KnownCategoryId,
  TargetWeights,
} from "./types";

export const CUSTOM_BUCKET_VERSION = 2;

export interface CustomBucketValidation {
  ok: boolean;
  sum: number;
  errors: string[];
}

export function defaultCustomBucket(): CustomBucket {
  return customBucketFromWeights(CONSERVATIVE_WEIGHTS);
}

export function customBucketFromWeights(weights: TargetWeights): CustomBucket {
  return {
    categories: CATEGORIES.filter((category) => {
      const value = weights[category.id];
      return typeof value === "number" && Number.isFinite(value) && value > 0;
    }).map((category) => ({
      id: category.id,
      name: category.name,
      tickers: [...category.tickers],
      targetPct: Math.round(weights[category.id] ?? 0),
    })),
  };
}

export function draftsFromBucket(bucket: CustomBucket): CustomCategoryDraft[] {
  return bucket.categories.map((category) => ({
    id: category.id,
    name: category.name,
    tickers: [...category.tickers],
    percentRaw: category.targetPct > 0 ? String(category.targetPct) : "",
  }));
}

export function bucketFromDrafts(drafts: readonly CustomCategoryDraft[]): CustomBucket {
  return {
    categories: drafts.map((draft) => ({
      id: draft.id,
      name: draft.name.trim(),
      tickers: uniqueTickers(draft.tickers),
      targetPct: parsePositiveInteger(draft.percentRaw) ?? Number.NaN,
    })),
  };
}

export function categoriesFromBucket(bucket: CustomBucket): CategoryDef[] {
  return bucket.categories.map((category) => ({
    id: category.id,
    name: category.name,
    tickers: category.tickers,
  }));
}

export function weightsFromBucket(bucket: CustomBucket): TargetWeights {
  const weights: TargetWeights = {};
  for (const category of bucket.categories) weights[category.id] = category.targetPct;
  return weights;
}

export function parsePositiveInteger(raw: string): number | null {
  const text = raw.trim();
  if (!/^[1-9][0-9]*$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > 100) return null;
  return value;
}

export function validateCustomDrafts(drafts: readonly CustomCategoryDraft[]): CustomBucketValidation {
  const errors: string[] = [];
  if (drafts.length === 0) errors.push("Add at least one category.");

  const names = new Set<string>();
  const tickers = new Map<string, string>();
  let sum = 0;
  let sumReady = true;

  for (const draft of drafts) {
    const name = draft.name.trim();
    if (!name) {
      errors.push("Each category needs a name.");
    } else {
      const key = name.toLowerCase();
      if (names.has(key)) errors.push(`"${name}" is listed more than once.`);
      names.add(key);
    }

    const parsed = parsePositiveInteger(draft.percentRaw);
    if (parsed == null) {
      sumReady = false;
      errors.push(`${name || "A category"} needs a positive integer percent from 1 to 100.`);
    } else {
      sum += parsed;
    }

    const categoryTickers = uniqueTickers(draft.tickers);
    if (categoryTickers.length === 0) {
      errors.push(`${name || "A category"} needs at least one ticker so holdings can map into it.`);
    }
    for (const ticker of categoryTickers) {
      const owner = tickers.get(ticker);
      if (owner) errors.push(`${ticker} is already mapped to ${owner}.`);
      else tickers.set(ticker, name || draft.id);
    }
  }

  if (sumReady && sum !== 100) {
    errors.push(`Custom weights must sum to exactly 100%. They currently sum to ${sum}%.`);
  } else if (!sumReady) {
    errors.push("Custom weights must sum to exactly 100%.");
  }

  return { ok: errors.length === 0, sum, errors };
}

export function validateCustomBucket(bucket: CustomBucket): CustomBucketValidation {
  return validateCustomDrafts(draftsFromBucket(bucket));
}

export function availableKnownCategories(drafts: readonly CustomCategoryDraft[]): CategoryDef[] {
  const used = new Set(drafts.map((draft) => draft.id));
  return CATEGORIES.filter((category) => !used.has(category.id));
}

export function addKnownCategory(
  drafts: readonly CustomCategoryDraft[],
  categoryId: KnownCategoryId,
): CustomCategoryDraft[] {
  if (drafts.some((draft) => draft.id === categoryId)) return [...drafts];
  const category = categoryById(categoryId);
  return [
    ...drafts,
    {
      id: category.id,
      name: category.name,
      tickers: [...category.tickers],
      percentRaw: "",
    },
  ];
}

export function addNamedCategory(
  drafts: readonly CustomCategoryDraft[],
  name: string,
  tickersRaw: string,
): { drafts: CustomCategoryDraft[]; error: string | null } {
  const trimmed = name.trim();
  if (!trimmed) return { drafts: [...drafts], error: "Enter a category name." };
  if (drafts.some((draft) => draft.name.trim().toLowerCase() === trimmed.toLowerCase())) {
    return { drafts: [...drafts], error: `"${trimmed}" is already in this bucket.` };
  }
  const tickers = uniqueTickers(tickersRaw.split(/[\s,]+/));
  if (tickers.length === 0) {
    return { drafts: [...drafts], error: "A custom-named category needs at least one ticker." };
  }
  const claimed = claimedTickers(drafts);
  const conflict = tickers.find((ticker) => claimed.has(ticker));
  if (conflict) {
    return { drafts: [...drafts], error: `${conflict} is already mapped to ${claimed.get(conflict)}.` };
  }
  return {
    drafts: [
      ...drafts,
      {
        id: customCategoryId(trimmed, drafts),
        name: trimmed,
        tickers,
        percentRaw: "",
      },
    ],
    error: null,
  };
}

export function removeCategory(drafts: readonly CustomCategoryDraft[], categoryId: string): CustomCategoryDraft[] {
  return drafts.filter((draft) => draft.id !== categoryId);
}

export function mapTickerInCategories(symbol: string, categories: readonly CategoryDef[]): string | null {
  const key = normalizeSymbol(symbol);
  if (!key) return null;
  for (const category of categories) {
    if (category.tickers.some((ticker) => normalizeSymbol(ticker) === key)) return category.id;
  }
  return null;
}

export function serializeCustomBucket(bucket: CustomBucket): string {
  return JSON.stringify({
    version: CUSTOM_BUCKET_VERSION,
    categories: bucket.categories.map((category) => ({
      id: category.id,
      name: category.name,
      tickers: uniqueTickers(category.tickers),
      targetPct: category.targetPct,
    })),
  });
}

export function readCustomBucket(raw: string | null | undefined, fallback: CustomBucket): CustomBucket {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return fallback;
    const record = parsed as Record<string, unknown>;
    if (Array.isArray(record.categories)) {
      const categories: CustomCategory[] = [];
      for (const item of record.categories) {
        const category = readCategory(item);
        if (category) categories.push(category);
      }
      return categories.length > 0 ? migrateCustomBucket({ categories }) : fallback;
    }
    return customBucketFromWeights(migrateTargetWeights(record as TargetWeights));
  } catch {
    return fallback;
  }
}

function readCategory(item: unknown): CustomCategory | null {
  if (!item || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.name !== "string") return null;
  const tickers = Array.isArray(record.tickers)
    ? uniqueTickers(record.tickers.filter((ticker): ticker is string => typeof ticker === "string"))
    : [];
  const targetPct = typeof record.targetPct === "number" ? record.targetPct : Number.NaN;
  return {
    id: record.id,
    name: record.name,
    tickers,
    targetPct,
  };
}

function uniqueTickers(tickers: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ticker of tickers) {
    const key = normalizeSymbol(ticker);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function claimedTickers(drafts: readonly CustomCategoryDraft[]): Map<string, string> {
  const claimed = new Map<string, string>();
  for (const draft of drafts) {
    for (const ticker of uniqueTickers(draft.tickers)) {
      if (!claimed.has(ticker)) claimed.set(ticker, draft.name);
    }
  }
  return claimed;
}

function customCategoryId(name: string, drafts: readonly CustomCategoryDraft[]): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "category";
  let id = `custom:${slug}`;
  let n = 2;
  const used = new Set(drafts.map((draft) => draft.id));
  while (used.has(id)) {
    id = `custom:${slug}-${n}`;
    n += 1;
  }
  return id;
}
