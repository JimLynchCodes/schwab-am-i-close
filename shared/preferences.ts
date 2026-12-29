import { cloneWeights, emptyWeights, presetWeights } from "./buckets";
import { validateCustomWeights } from "./allocation";
import type { BucketId, TargetWeights } from "./types";

export const MODE_STORAGE_KEY = "am-i-close-mode";
export const BUCKET_STORAGE_KEY = "am-i-close-bucket";
export const CUSTOM_STORAGE_KEY = "am-i-close-custom-weights";
export const ACCOUNTS_STORAGE_KEY = "am-i-close-accounts";

export function parseBucketId(raw: string | null | undefined): BucketId {
  if (raw === "aggressive" || raw === "custom" || raw === "conservative") return raw;
  return "conservative";
}

export function readCustomWeights(raw: string | null | undefined): TargetWeights {
  if (!raw) return presetWeights("conservative");
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return presetWeights("conservative");
    const weights = cloneWeights(parsed as TargetWeights);
    return weights;
  } catch {
    return presetWeights("conservative");
  }
}

export function serializeCustomWeights(weights: TargetWeights): string {
  return JSON.stringify(cloneWeights(weights));
}

export function customWeightsOrFallback(weights: TargetWeights): TargetWeights {
  return validateCustomWeights(weights).ok ? cloneWeights(weights) : presetWeights("conservative");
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

export function emptyCustomDraft(): TargetWeights {
  return emptyWeights();
}
