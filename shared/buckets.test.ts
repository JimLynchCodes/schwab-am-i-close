import { describe, expect, it } from "vitest";
import { CATEGORIES, REPORT_URL, mapTickerToCategory } from "./buckets";

describe("editable bucket file", () => {
  it("points at the Froth City report and lists unique tickers", () => {
    expect(REPORT_URL).toBe("https://froth-city.netlify.app/reports/index-funds/");
    const seen = new Set<string>();
    for (const category of CATEGORIES) {
      expect(category.tickers.length).toBeGreaterThan(0);
      for (const ticker of category.tickers) {
        expect(seen.has(ticker)).toBe(false);
        seen.add(ticker);
        expect(mapTickerToCategory(ticker)).toBe(category.id);
      }
    }
  });
});
