import { normalizeSymbol } from "./buckets";
import type { Holding, KnownCategoryId } from "./types";

export interface GearedEtf {
  ticker: string;
  name: string;
  /** Daily target. Negative means inverse. */
  leverage: number;
  underlying: string;
  /** Category for a leveraged long ETF. Inverse ETFs go to Shorts instead. */
  longCategory: KnownCategoryId | null;
  inverse: boolean;
  leveraged: boolean;
}

/**
 * Verified from issuer pages or current prospectuses.
 * SPCS is not in this list: no issuer page confirmed that ticker.
 */
export const GEARED_ETFS: readonly GearedEtf[] = [
  etf("ANSS", "Leverage Shares 1x Short Anthropic Daily ETF", -1, "ANT", null),
  etf("ORCS", "Direxion Daily ORCL Bear 1X ETF", -1, "ORCL", null),
  etf("TSLS", "Direxion Daily TSLA Bear 1X ETF", -1, "TSLA", null),
  etf("TSLQ", "Tradr 2X Short TSLA Daily ETF", -2, "TSLA", null),
  etf("NVDS", "Tradr 1.5X Short NVDA Daily ETF", -1.5, "NVDA", null),
  etf("SQQQ", "ProShares UltraPro Short QQQ", -3, "QQQ", null),
  etf("SH", "ProShares Short S&P500", -1, "SPY", null),
  etf("PSQ", "ProShares Short QQQ", -1, "QQQ", null),
  etf("SDS", "ProShares UltraShort S&P500", -2, "SPY", null),
  etf("SPXU", "ProShares UltraPro Short S&P500", -3, "SPY", null),
  etf("SOXS", "Direxion Daily Semiconductor Bear 3X ETF", -3, "semiconductor index", null),
  etf("QID", "ProShares UltraShort QQQ", -2, "QQQ", null),
  etf("SSPC", "Leverage Shares 2x Short SPCX Daily ETF", -2, "SPCX", null),
  etf("SPCG", "Tradr 2X Short SpaceX Daily ETF", -2, "SPCX", null),
  etf("TQQQ", "ProShares UltraPro QQQ", 3, "QQQ", "nasdaq"),
  etf("QLD", "ProShares Ultra QQQ", 2, "QQQ", "nasdaq"),
  etf("SOXL", "Direxion Daily Semiconductor Bull 3X ETF", 3, "semiconductor index", "semis"),
  etf("UPRO", "ProShares UltraPro S&P500", 3, "SPY", "sp500"),
  etf("SSO", "ProShares Ultra S&P500", 2, "SPY", "sp500"),
  etf("SPXL", "Direxion Daily S&P 500 Bull 3X ETF", 3, "SPY", "sp500"),
  etf("NVDL", "GraniteShares 2x Long NVDA Daily ETF", 2, "NVDA", "semis"),
  etf("TSLL", "Direxion Daily TSLA Bull 2X ETF", 2, "TSLA", "mag"),
  etf("TECL", "Direxion Daily Technology Bull 3X ETF", 3, "XLK", "nasdaq"),
];

const BY_TICKER = new Map(GEARED_ETFS.map((item) => [item.ticker, item]));

export const LEVERAGED_WARNING =
  "Leveraged ETF: daily reset and volatility decay. Don't hold long term, dump these quickly.";

export function gearedEtf(holding: Pick<Holding, "symbol" | "description">): GearedEtf | null {
  const ticker = normalizeSymbol(holding.symbol);
  const known = BY_TICKER.get(ticker);
  if (known) return known;
  return fromDescription(ticker, holding.description);
}

export function isInverseEtf(holding: Pick<Holding, "symbol" | "description" | "quantity">): boolean {
  const geared = gearedEtf(holding);
  return Boolean(geared?.inverse && holding.quantity > 0);
}

export function isLeveragedEtf(holding: Pick<Holding, "symbol" | "description">): boolean {
  return Boolean(gearedEtf(holding)?.leveraged);
}

export function inverseTag(holding: Pick<Holding, "symbol" | "description">): string | null {
  const geared = gearedEtf(holding);
  if (!geared?.inverse) return null;
  const factor = formatLeverage(geared.leverage);
  return geared.underlying ? `Inverse ETF, ${factor} of ${geared.underlying}` : `Inverse ETF, ${factor}`;
}

export function longCategoryForGearedEtf(holding: Pick<Holding, "symbol" | "description">): KnownCategoryId | null {
  const geared = gearedEtf(holding);
  if (!geared || geared.inverse) return null;
  return geared.longCategory;
}

/** Effective short exposure uses market value times the daily leverage factor. */
export function effectiveExposure(holding: Pick<Holding, "symbol" | "description" | "marketValue" | "quantity">): number {
  const geared = gearedEtf(holding);
  if (geared?.inverse && holding.quantity > 0) return holding.marketValue * geared.leverage;
  return holding.marketValue;
}

function etf(
  ticker: string,
  name: string,
  leverage: number,
  underlying: string,
  longCategory: KnownCategoryId | null,
): GearedEtf {
  return {
    ticker,
    name,
    leverage,
    underlying,
    longCategory,
    inverse: leverage < 0,
    leveraged: Math.abs(leverage) > 1,
  };
}

function fromDescription(ticker: string, description: string | null): GearedEtf | null {
  const text = description?.trim() ?? "";
  if (!text) return null;
  const lower = text.toLowerCase();
  const inverse = /\b(inverse|bear)\b|-1x|-2x|-3x|\bshort\b(?!-term)/.test(lower);
  const leveraged = /\b([23](?:\.\d+)?x|ultra|leveraged)\b/.test(lower) || (/\bdaily\b/.test(lower) && /\b(bull|bear|long|short)\b/.test(lower));
  if (!inverse && !leveraged) return null;
  const leverage = inverse ? -inferredMultiple(lower) : inferredMultiple(lower);
  return {
    ticker,
    name: text,
    leverage,
    underlying: "",
    longCategory: null,
    inverse,
    leveraged: Math.abs(leverage) > 1 || leveraged,
  };
}

function inferredMultiple(text: string): number {
  const match = text.match(/(-?\d(?:\.\d+)?)\s*x/);
  if (!match) return 1;
  return Math.abs(Number(match[1])) || 1;
}

function formatLeverage(leverage: number): string {
  const abs = Math.abs(leverage);
  const label = Number.isInteger(abs) ? `${abs}` : `${abs}`;
  return `${leverage < 0 ? "-" : ""}${label}x`;
}
