import type { AccountHoldings, Holding } from "./types";
import { quoteMark, type LevelOneQuote } from "./streamer";

export type LiveStatus = "live" | "polling" | "disconnected";

export function nextBackoffMs(attempt: number, baseMs = 1000, maxMs = 30_000): number {
  const exp = Math.max(0, attempt);
  return Math.min(maxMs, baseMs * 2 ** exp);
}

/** Poll only while the stream is not healthy. A healthy stream must not poll. */
export function shouldPoll(status: LiveStatus): boolean {
  return status !== "live";
}

export function applyQuoteMarks(books: readonly AccountHoldings[], quotes: ReadonlyMap<string, LevelOneQuote>): AccountHoldings[] {
  return books.map((book) => ({
    ...book,
    holdings: book.holdings.map((holding) => markHolding(holding, quotes.get(holding.symbol))),
  }));
}

export function heldSymbols(books: readonly AccountHoldings[]): string[] {
  const symbols = new Set<string>();
  for (const book of books) {
    if (book.error) continue;
    for (const holding of book.holdings) {
      if (holding.symbol) symbols.add(holding.symbol);
    }
    for (const order of book.openOrders ?? []) {
      if (order.symbol) symbols.add(order.symbol);
    }
  }
  return [...symbols].sort();
}

export function changedValueKeys(
  previous: ReadonlyMap<string, number>,
  next: ReadonlyMap<string, number>,
): string[] {
  const changed: string[] = [];
  for (const [key, value] of next) {
    const before = previous.get(key);
    if (before == null || Math.abs(before - value) >= 0.005) changed.push(key);
  }
  return changed;
}

function markHolding(holding: Holding, quote: LevelOneQuote | undefined): Holding {
  if (!quote) return holding;
  const mark = quoteMark(quote);
  if (mark == null) return holding;
  return { ...holding, marketValue: holding.quantity * mark };
}
