import type { Holding } from "./types";

/**
 * A short is a position Schwab reports with shortQuantity, which this app stores
 * as a negative quantity. A negative market value is treated the same way.
 */
export function isShortPosition(holding: Pick<Holding, "quantity" | "marketValue">): boolean {
  return holding.quantity < 0 || holding.marketValue < 0;
}
