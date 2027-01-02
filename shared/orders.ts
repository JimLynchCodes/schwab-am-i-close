import type { OpenOrder } from "./types";

const OPEN_STATUSES = new Set([
  "AWAITING_PARENT_ORDER",
  "AWAITING_CONDITION",
  "AWAITING_STOP_CONDITION",
  "AWAITING_MANUAL_REVIEW",
  "ACCEPTED",
  "AWAITING_UR_OUT",
  "PENDING_ACTIVATION",
  "QUEUED",
  "WORKING",
  "PENDING_CANCEL",
  "PENDING_REPLACE",
  "NEW",
  "AWAITING_RELEASE_TIME",
  "PENDING_ACKNOWLEDGEMENT",
  "PENDING_RECALL",
]);

const QUOTE_ORDER_TYPES = new Set(["MARKET", "MARKET_ON_CLOSE", "TRAILING_STOP"]);

/**
 * Read open orders from GET /accounts/{accountNumber}/orders.
 * Schwab requires fromEnteredTime and toEnteredTime. status is optional, so the
 * server asks for the last 60 days and keeps orders whose status is still open.
 */
export function openOrdersFromSchwab(body: unknown, accountHash: string): OpenOrder[] {
  const rows = Array.isArray(body) ? body : [];
  const orders: OpenOrder[] = [];
  for (const item of rows) collectOrders(item, accountHash, orders);
  return orders;
}

export function openOrderNotional(
  orders: readonly OpenOrder[],
  quotes: Readonly<Record<string, number>> = {},
): number {
  let total = 0;
  for (const order of orders) {
    const price = orderPrice(order, quotes);
    if (price == null) continue;
    total += Math.abs(order.quantity) * price;
  }
  return Math.round(total * 100) / 100;
}

export function orderSymbols(orders: readonly OpenOrder[]): string[] {
  return [...new Set(orders.map((order) => order.symbol).filter(Boolean))];
}

function collectOrders(item: unknown, accountHash: string, orders: OpenOrder[]): void {
  if (!item || typeof item !== "object") return;
  const record = item as Record<string, unknown>;
  const children = Array.isArray(record.childOrderStrategies) ? record.childOrderStrategies : [];
  for (const child of children) collectOrders(child, accountHash, orders);
  const status = typeof record.status === "string" ? record.status : "";
  if (!OPEN_STATUSES.has(status)) return;
  const legs = Array.isArray(record.orderLegCollection) ? record.orderLegCollection : [];
  const orderType = typeof record.orderType === "string" ? record.orderType : "UNKNOWN";
  const price = orderLimitPrice(record, orderType);
  const remaining = numeric(record.remainingQuantity);
  for (const leg of legs) {
    if (!leg || typeof leg !== "object") continue;
    const legRecord = leg as Record<string, unknown>;
    const instrument = legRecord.instrument && typeof legRecord.instrument === "object"
      ? (legRecord.instrument as Record<string, unknown>)
      : null;
    const symbol = typeof instrument?.symbol === "string" ? instrument.symbol.trim().toUpperCase() : "";
    if (!symbol) continue;
    const legQuantity = numeric(legRecord.quantity) ?? 0;
    const quantity = legs.length === 1 && remaining != null ? remaining : legQuantity;
    if (quantity === 0) continue;
    orders.push({ symbol, quantity, orderType, price, accountHash });
  }
}

function orderLimitPrice(record: Record<string, unknown>, orderType: string): number | null {
  if (QUOTE_ORDER_TYPES.has(orderType)) return null;
  if (orderType === "STOP" || orderType === "TRAILING_STOP") return numeric(record.stopPrice);
  return numeric(record.price) ?? numeric(record.stopPrice);
}

function orderPrice(order: OpenOrder, quotes: Readonly<Record<string, number>>): number | null {
  if (order.price != null) return order.price;
  const quote = quotes[order.symbol];
  return quote != null && Number.isFinite(quote) ? quote : null;
}

function numeric(value: unknown): number | null {
  const numericValue = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(numericValue) ? numericValue : null;
}
