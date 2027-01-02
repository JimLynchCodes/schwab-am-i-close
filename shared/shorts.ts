import { isInverseEtf } from "./gearedEtfs";
import type { Holding } from "./types";

/**
 * A short is a position Schwab reports with shortQuantity, which this app stores
 * as a negative quantity. A negative market value is treated the same way.
 */
export function isShortPosition(holding: Pick<Holding, "quantity" | "marketValue">): boolean {
  return holding.quantity < 0 || holding.marketValue < 0;
}

/**
 * Short exposure is a short share position, or an inverse ETF held long.
 * A short position in an inverse ETF is economically long the underlying, so it
 * is not treated as short exposure.
 */
export function isShortExposure(
  holding: Pick<Holding, "symbol" | "description" | "quantity" | "marketValue">,
): boolean {
  if (isInverseEtf(holding)) return true;
  if (holding.quantity < 0 && isInverseEtf({ ...holding, quantity: Math.abs(holding.quantity) })) return false;
  return isShortPosition(holding);
}
