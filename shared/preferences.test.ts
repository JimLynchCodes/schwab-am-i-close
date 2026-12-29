import { describe, expect, it } from "vitest";
import { CONSERVATIVE_WEIGHTS } from "./buckets";
import { parseAccountSelection, parseBucketId, readCustomWeights, serializeCustomWeights } from "./preferences";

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
  });

  it("reads an account selection list", () => {
    expect(parseAccountSelection(null)).toBe("all");
    expect(parseAccountSelection("all")).toBe("all");
    expect(parseAccountSelection('["hash-a","hash-b"]')).toEqual(["hash-a", "hash-b"]);
  });
});
