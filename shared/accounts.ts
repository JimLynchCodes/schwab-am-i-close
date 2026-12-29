import type { AccountSummary } from "./types";

export interface AccountNumberRow {
  accountNumber: string;
  hashValue: string;
}

/** Last-four mask. The full account number is never returned to the browser. */
export function maskAccountNumber(accountNumber: string): string {
  const compact = accountNumber.replace(/\s+/g, "");
  const tail = compact.slice(-4);
  return `••••${tail || "????"}`;
}

/**
 * Labels are the masked account number. If two accounts share the same last four,
 * the last four of the hash are appended so the selector can tell them apart.
 * The plaintext account number prefix is not included.
 */
export function labelAccounts(rows: AccountNumberRow[]): AccountSummary[] {
  const masked = rows.map((row) => maskAccountNumber(row.accountNumber));
  const counts = new Map<string, number>();
  for (const label of masked) counts.set(label, (counts.get(label) ?? 0) + 1);
  return rows.map((row, index) => {
    const base = masked[index] ?? "••••????";
    const collision = (counts.get(base) ?? 0) > 1;
    const hashTail = row.hashValue.slice(-4);
    return {
      hashValue: row.hashValue,
      label: collision ? `${base} · ${hashTail}` : base,
    };
  });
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
