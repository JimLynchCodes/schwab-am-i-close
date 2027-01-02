import { CATEGORIES } from "./buckets";
import type { ClassificationOverrides, CustomBucket, TargetWeights } from "./types";

/** Stable id for the memory category. The display label can change without losing saved data. */
export const MEMORY_CATEGORY_ID = "memory";
export const MEMORY_CATEGORY_NAME = "AI Memory / South Korea";

const LEGACY_MEMORY_NAMES = [
  "High Bandwidth RAM / Korea",
  "High Bandwidth Memory / Korea",
  "HBM RAM/Korea",
  "HBM RAM / Korea",
];

export function canonicalCategoryId(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (trimmed === MEMORY_CATEGORY_ID) return MEMORY_CATEGORY_ID;
  const lower = trimmed.toLowerCase();
  if (lower === MEMORY_CATEGORY_NAME.toLowerCase()) return MEMORY_CATEGORY_ID;
  if (LEGACY_MEMORY_NAMES.some((name) => name.toLowerCase() === lower)) return MEMORY_CATEGORY_ID;
  return trimmed;
}

export function displayNameForCategory(id: string, savedName: string): string {
  const known = CATEGORIES.find((category) => category.id === id);
  return known ? known.name : savedName;
}

export function migrateCustomBucket(bucket: CustomBucket): CustomBucket {
  return {
    categories: bucket.categories.map((category) => {
      const id = category.id.startsWith("custom:")
        ? category.id
        : canonicalCategoryId(category.id) === MEMORY_CATEGORY_ID || canonicalCategoryId(category.name) === MEMORY_CATEGORY_ID
          ? MEMORY_CATEGORY_ID
          : category.id;
      return {
        ...category,
        id,
        name: displayNameForCategory(id, category.name),
      };
    }),
  };
}

export function migrateTargetWeights(weights: TargetWeights): TargetWeights {
  const next: TargetWeights = {};
  for (const [key, value] of Object.entries(weights)) {
    if (typeof value !== "number") continue;
    next[canonicalCategoryId(key)] = value;
  }
  return next;
}

export function migrateOverrides(overrides: ClassificationOverrides): ClassificationOverrides {
  const next: ClassificationOverrides = {};
  for (const [symbol, categoryId] of Object.entries(overrides)) {
    next[symbol] = categoryId === "other" ? "other" : canonicalCategoryId(categoryId);
  }
  return next;
}
