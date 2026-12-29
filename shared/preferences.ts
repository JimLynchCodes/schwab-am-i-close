import { presetWeights } from "./buckets";
import {
  customBucketFromWeights,
  defaultCustomBucket,
  readCustomBucket,
  serializeCustomBucket,
  validateCustomBucket,
} from "./customBucket";
import type { BucketId, CustomBucket, TargetWeights } from "./types";

export const MODE_STORAGE_KEY = "am-i-close-mode";
export const BUCKET_STORAGE_KEY = "am-i-close-bucket";
export const CUSTOM_STORAGE_KEY = "am-i-close-custom-weights";
export const ACCOUNTS_STORAGE_KEY = "am-i-close-accounts";

export function parseBucketId(raw: string | null | undefined): BucketId {
  if (raw === "aggressive" || raw === "custom" || raw === "conservative") return raw;
  return "conservative";
}

export function readCustomWeights(raw: string | null | undefined): TargetWeights {
  const bucket = readStoredCustomBucket(raw);
  const weights: TargetWeights = {};
  for (const category of bucket.categories) weights[category.id] = category.targetPct;
  return weights;
}

export function readStoredCustomBucket(raw: string | null | undefined): CustomBucket {
  return readCustomBucket(raw, defaultCustomBucket());
}

export function serializeCustomWeights(weights: TargetWeights): string {
  return serializeCustomBucket(customBucketFromWeights(weights));
}

export function customBucketOrFallback(bucket: CustomBucket): CustomBucket {
  return validateCustomBucket(bucket).ok ? bucket : defaultCustomBucket();
}

export function customWeightsOrFallback(weights: TargetWeights): TargetWeights {
  const bucket = customBucketFromWeights(weights);
  const safe = customBucketOrFallback(bucket);
  const next: TargetWeights = {};
  for (const category of safe.categories) next[category.id] = category.targetPct;
  return Object.keys(next).length > 0 ? next : presetWeights("conservative");
}

export function parseAccountSelection(raw: string | null | undefined): "all" | string[] {
  if (!raw || raw === "all") return "all";
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return "all";
    const hashes = parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
    return hashes.length > 0 ? hashes : "all";
  } catch {
    return "all";
  }
}
