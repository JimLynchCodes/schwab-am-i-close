import type { AccountHoldings, AccountSummary } from "./types";
import { ACCOUNT_DOT_MASK } from "./accounts";

export type AccountSelection = "all" | string;

/** Clicking an account replaces the selection. It never adds a second account. */
export function selectAccount(hashValue: string): AccountSelection {
  const hash = hashValue.trim();
  return hash ? hash : "all";
}

export function selectAllAccounts(): AccountSelection {
  return "all";
}

/**
 * Stored values used to be a list, because chips could accumulate.
 * A single saved hash stays selected. Anything else, including two hashes, shows every account.
 */
export function parseAccountSelection(raw: string | null | undefined): AccountSelection {
  if (!raw || raw === "all") return "all";
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "string") return selectAccount(parsed);
    if (!Array.isArray(parsed)) return "all";
    const hashes = parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    return hashes.length === 1 ? hashes[0]!.trim() : "all";
  } catch {
    return selectAccount(raw);
  }
}

export function serializeAccountSelection(selection: AccountSelection): string {
  return selection === "all" ? "all" : JSON.stringify([selection]);
}

/** Match books by Schwab hash. The masked label is the same for every account and must not be used. */
export function booksForSelection(
  books: readonly AccountHoldings[],
  selection: AccountSelection,
): AccountHoldings[] {
  if (selection === "all") return [...books];
  return books.filter((book) => book.account.hashValue === selection);
}

export function selectionStillPresent(selection: AccountSelection, accounts: readonly AccountSummary[]): AccountSelection {
  if (selection === "all" || accounts.length === 0) return selection;
  return accounts.some((account) => account.hashValue === selection) ? selection : "all";
}

export function showingLabel(selection: AccountSelection, accounts: readonly AccountSummary[]): string {
  if (selection === "all") return "Showing: All accounts";
  const account = accounts.find((item) => item.hashValue === selection);
  const nickname = account?.nickname?.trim();
  return nickname ? `Showing: Account ${ACCOUNT_DOT_MASK} · ${nickname}` : `Showing: Account ${ACCOUNT_DOT_MASK}`;
}
