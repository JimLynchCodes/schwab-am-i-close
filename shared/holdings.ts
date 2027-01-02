import { securitiesRecord } from "./accounts";
import type { AccountSummary, Holding } from "./types";

export interface ParsedAccountBook {
  cash: number;
  holdings: Holding[];
  liquidationValue: number | null;
}

/**
 * Read cash and positions from GET /accounts/{hash}?fields=positions.
 * Cash prefers currentBalances.cashBalance. If that field is missing,
 * cash is liquidationValue minus the sum of position market values.
 */
export function holdingsFromSchwabAccount(
  body: unknown,
  account: Pick<AccountSummary, "hashValue" | "label">,
): ParsedAccountBook | null {
  const record = securitiesRecord(body);
  if (!record) return null;
  const positions = Array.isArray(record.positions) ? record.positions : null;
  if (positions == null && record.currentBalances == null && record.initialBalances == null) return null;

  const holdings: Holding[] = [];
  if (positions) {
    for (const item of positions) {
      const holding = holdingFromPosition(item, account);
      if (holding) holdings.push(holding);
    }
  }

  const balances = balancesRecord(record);
  const liquidationValue = numericField(balances, "liquidationValue");
  const cashBalance = numericField(balances, "cashBalance");
  const positionValue = holdings.reduce((sum, holding) => sum + holding.marketValue, 0);
  const cash =
    cashBalance != null
      ? cashBalance
      : liquidationValue != null
        ? liquidationValue - positionValue
        : 0;

  return {
    cash,
    holdings,
    liquidationValue,
  };
}

export function symbolsMissingMarketValue(rawPositions: unknown): string[] {
  if (!Array.isArray(rawPositions)) return [];
  const missing: string[] = [];
  for (const item of rawPositions) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (numericField(record, "marketValue") != null) continue;
    const symbol = positionSymbol(record);
    if (symbol) missing.push(symbol);
  }
  return [...new Set(missing)];
}

export function applyQuotesToHoldings(
  holdings: Holding[],
  quotes: Readonly<Record<string, number>>,
): Holding[] {
  return holdings.map((holding) => {
    if (holding.marketValue !== 0 || holding.quantity === 0) return holding;
    const mark = quotes[holding.symbol] ?? quotes[holding.symbol.toUpperCase()];
    if (mark == null || !Number.isFinite(mark)) return holding;
    return { ...holding, marketValue: holding.quantity * mark };
  });
}

export function extractRawPositions(body: unknown): unknown[] | null {
  const record = securitiesRecord(body);
  if (!record) return null;
  return Array.isArray(record.positions) ? record.positions : null;
}

function holdingFromPosition(
  item: unknown,
  account: Pick<AccountSummary, "hashValue" | "label">,
): Holding | null {
  if (!item || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  const symbol = positionSymbol(record);
  if (!symbol) return null;
  const longQuantity = positiveQuantity(record.longQuantity);
  const shortQuantity = positiveQuantity(record.shortQuantity);
  const quantity = longQuantity - shortQuantity;
  if (quantity === 0 && longQuantity === 0 && shortQuantity === 0) return null;
  const marketValue = signedMarketValue(record, quantity, shortQuantity > 0);
  const instrument = instrumentRecord(record);
  return {
    symbol,
    description: textField(instrument, "description") ?? textField(record, "description"),
    assetType: textField(instrument, "assetType") ?? textField(record, "assetType"),
    sector: firstText(instrument, record, ["sector", "sectorName"]),
    industry: firstText(instrument, record, ["industry", "industryName"]),
    quantity,
    marketValue,
    accountHash: account.hashValue,
    accountLabel: account.label,
  };
}

function firstText(
  instrument: Record<string, unknown> | null,
  record: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = textField(instrument, key) ?? textField(record, key);
    if (value) return value;
  }
  const fundamental = instrument?.fundamental;
  if (fundamental && typeof fundamental === "object") {
    for (const key of keys) {
      const value = textField(fundamental as Record<string, unknown>, key);
      if (value) return value;
    }
  }
  return null;
}

function signedMarketValue(record: Record<string, unknown>, quantity: number, short: boolean): number {
  const marketValue = numericField(record, "marketValue");
  if (marketValue != null) {
    // Schwab normally sends a negative marketValue for a short. If a payload
    // sends the liability as a positive number, store it as negative so net liq
    // stays longs + cash - short liability.
    if (short && marketValue > 0) return -marketValue;
    return marketValue;
  }
  const averagePrice = numericField(record, "averagePrice");
  if (averagePrice != null) return quantity * averagePrice;
  return 0;
}

function balancesRecord(record: Record<string, unknown>): Record<string, unknown> | null {
  if (record.currentBalances && typeof record.currentBalances === "object") {
    return record.currentBalances as Record<string, unknown>;
  }
  if (record.initialBalances && typeof record.initialBalances === "object") {
    return record.initialBalances as Record<string, unknown>;
  }
  return null;
}

function positionSymbol(record: Record<string, unknown>): string | null {
  const instrument = instrumentRecord(record);
  const symbol = textField(instrument, "symbol") ?? textField(record, "symbol");
  return symbol ? symbol.toUpperCase() : null;
}

function instrumentRecord(record: Record<string, unknown>): Record<string, unknown> | null {
  if (record.instrument && typeof record.instrument === "object") {
    return record.instrument as Record<string, unknown>;
  }
  return null;
}

function textField(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function numericField(record: Record<string, unknown> | null, key: string): number | null {
  if (!record) return null;
  const value = record[key];
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(numeric) ? numeric : null;
}

function positiveQuantity(value: unknown): number {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return numeric;
}
