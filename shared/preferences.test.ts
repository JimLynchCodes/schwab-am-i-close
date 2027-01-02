import { describe, expect, it } from "vitest";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import { defaultCustomBucket, serializeCustomBucket } from "./customBucket";
import {
  parseAccountSelection,
  parseBucketId,
  readCustomWeights,
  readStoredCustomBucket,
  serializeCustomWeights,
} from "./preferences";

describe("saved preferences", () => {
  it("defaults unknown buckets to Conservative Growth", () => {
    expect(parseBucketId(null)).toBe("conservative");
    expect(parseBucketId("aggressive")).toBe("aggressive");
    expect(parseBucketId("custom")).toBe("custom");
    expect(parseBucketId("nope")).toBe("conservative");
  });

  it("round-trips custom weights and falls back when storage is junk", () => {
    const raw = serializeCustomWeights(CONSERVATIVE_WEIGHTS);
    expect(readCustomWeights(raw).bonds).toBe(26);
    expect(readCustomWeights("not-json").sp500).toBe(17);
    expect(readStoredCustomBucket(serializeCustomBucket(defaultCustomBucket())).categories).toHaveLength(13);
  });

  it("reads an account selection list", () => {
    expect(parseAccountSelection(null)).toBe("all");
    expect(parseAccountSelection("all")).toBe("all");
    expect(parseAccountSelection('["hash-a"]')).toBe("hash-a");
    expect(parseAccountSelection('["hash-a","hash-b"]')).toBe("all");
  });
});
