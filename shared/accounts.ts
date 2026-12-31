import type { AccountSummary } from "./types";

export interface AccountNumberRow {
  accountNumber: string;
  hashValue: string;
}

/** Fixed-length mask. The hidden display never shows digits or the real length. */
export const ACCOUNT_DOT_MASK = "••••••••";

export function hiddenAccountLabel(): string {
  return `Account: ${ACCOUNT_DOT_MASK}`;
}

/**
 * Keeps the full account number for the reveal control.
 * The default label is "Account:" plus a fixed dot mask, with no digits.
 */
export function labelAccounts(rows: AccountNumberRow[]): AccountSummary[] {
  return rows.map((row) => ({
    hashValue: row.hashValue,
    accountNumber: row.accountNumber.replace(/\s+/g, ""),
    label: hiddenAccountLabel(),
  }));
}

export interface AccountProfile {
  type: string | null;
  nickname: string | null;
}

/** Type and nickname from GET /accounts/{hash}?fields=positions. */
export function accountProfileFromSchwab(body: unknown): AccountProfile {
  const record = securitiesRecord(body);
  return {
    type: textField(record, "type"),
    nickname: textField(record, "nickname") ?? textField(record, "accountName"),
  };
}

export function securitiesRecord(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) {
    for (const item of body) {
      const found = securitiesRecord(item);
      if (found) return found;
    }
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (record.securitiesAccount && typeof record.securitiesAccount === "object") {
    return record.securitiesAccount as Record<string, unknown>;
  }
  if (record.account && typeof record.account === "object") {
    return securitiesRecord(record.account);
  }
  if (typeof record.type === "string" || Array.isArray(record.positions) || record.currentBalances) {
    return record;
  }
  return null;
}

function textField(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}
