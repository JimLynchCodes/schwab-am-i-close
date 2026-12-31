/**
 * Schwab Streamer request and response shapes.
 *
 * Source: Schwab Streamer API documentation.
 * GET /trader/v1/userPreference returns streamerInfo with streamerSocketUrl,
 * schwabClientCustomerId, schwabClientCorrelId, schwabClientChannel, and
 * schwabClientFunctionId.
 *
 * LEVELONE_EQUITIES fields used here:
 * 0 Symbol, 1 Bid Price, 2 Ask Price, 3 Last Price, 33 Mark Price.
 * Quote delivery is Change: a later message may include only the fields that moved.
 *
 * ACCT_ACTIVITY fields:
 * seq, key, 1 Account, 2 Message Type, 3 Message Data.
 * The documented SUBS example uses keys "Account Activity" and fields "0,1,2,3".
 */

export interface StreamerInfo {
  streamerSocketUrl: string;
  schwabClientCustomerId: string;
  schwabClientCorrelId: string;
  schwabClientChannel: string;
  schwabClientFunctionId: string;
}

export interface LevelOneQuote {
  symbol: string;
  bid: number | null;
  ask: number | null;
  last: number | null;
  mark: number | null;
}

export function streamerInfoFromPreferences(body: unknown): StreamerInfo | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const list = Array.isArray(record.streamerInfo) ? record.streamerInfo : null;
  const info = list?.[0];
  if (!info || typeof info !== "object") return null;
  const row = info as Record<string, unknown>;
  const streamerSocketUrl = text(row.streamerSocketUrl);
  const schwabClientCustomerId = text(row.schwabClientCustomerId);
  const schwabClientCorrelId = text(row.schwabClientCorrelId);
  const schwabClientChannel = text(row.schwabClientChannel);
  const schwabClientFunctionId = text(row.schwabClientFunctionId);
  if (!streamerSocketUrl || !schwabClientCustomerId || !schwabClientCorrelId || !schwabClientChannel || !schwabClientFunctionId) {
    return null;
  }
  return {
    streamerSocketUrl,
    schwabClientCustomerId,
    schwabClientCorrelId,
    schwabClientChannel,
    schwabClientFunctionId,
  };
}

export function loginRequest(info: StreamerInfo, accessToken: string, requestId: string): object {
  return {
    requests: [
      {
        requestid: requestId,
        service: "ADMIN",
        command: "LOGIN",
        SchwabClientCustomerId: info.schwabClientCustomerId,
        SchwabClientCorrelId: info.schwabClientCorrelId,
        parameters: {
          Authorization: accessToken,
          SchwabClientChannel: info.schwabClientChannel,
          SchwabClientFunctionId: info.schwabClientFunctionId,
        },
      },
    ],
  };
}

export function accountActivityRequest(info: StreamerInfo, requestId: string): object {
  return {
    requests: [
      {
        service: "ACCT_ACTIVITY",
        requestid: requestId,
        command: "SUBS",
        SchwabClientCustomerId: info.schwabClientCustomerId,
        SchwabClientCorrelId: info.schwabClientCorrelId,
        parameters: { keys: "Account Activity", fields: "0,1,2,3" },
      },
    ],
  };
}

export function levelOneRequest(info: StreamerInfo, requestId: string, symbols: readonly string[]): object {
  return {
    requests: [
      {
        service: "LEVELONE_EQUITIES",
        requestid: requestId,
        command: "SUBS",
        SchwabClientCustomerId: info.schwabClientCustomerId,
        SchwabClientCorrelId: info.schwabClientCorrelId,
        parameters: { keys: symbols.join(","), fields: "0,1,2,3,33" },
      },
    ],
  };
}

export function loginSucceeded(message: unknown): boolean {
  return responseCode(message, "ADMIN", "LOGIN") === 0;
}

export function loginDenied(message: unknown): boolean {
  return responseCode(message, "ADMIN", "LOGIN") === 3;
}

export function parseLevelOneQuotes(message: unknown, previous: ReadonlyMap<string, LevelOneQuote>): LevelOneQuote[] {
  const rows = dataRows(message, "LEVELONE_EQUITIES");
  const updated: LevelOneQuote[] = [];
  for (const row of rows) {
    const symbol = text(row.key) ?? text(row["0"]);
    if (!symbol) continue;
    const prior = previous.get(symbol) ?? { symbol, bid: null, ask: null, last: null, mark: null };
    updated.push({
      symbol,
      bid: numberOr(row["1"], prior.bid),
      ask: numberOr(row["2"], prior.ask),
      last: numberOr(row["3"], prior.last),
      mark: numberOr(row["33"], prior.mark),
    });
  }
  return updated;
}

export function isAccountActivity(message: unknown): boolean {
  return dataRows(message, "ACCT_ACTIVITY").some((row) => {
    const type = text(row["2"]);
    return type != null && type !== "SUBSCRIBED";
  });
}

export function quoteMark(quote: LevelOneQuote): number | null {
  if (quote.mark != null) return quote.mark;
  if (quote.last != null) return quote.last;
  if (quote.bid != null && quote.ask != null) return (quote.bid + quote.ask) / 2;
  return null;
}

function responseCode(message: unknown, service: string, command: string): number | null {
  if (!message || typeof message !== "object") return null;
  const response = (message as Record<string, unknown>).response;
  if (!Array.isArray(response)) return null;
  for (const item of response) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (row.service !== service || row.command !== command) continue;
    const content = row.content;
    if (!content || typeof content !== "object") return null;
    const code = (content as Record<string, unknown>).code;
    return typeof code === "number" ? code : null;
  }
  return null;
}

function dataRows(message: unknown, service: string): Array<Record<string, unknown>> {
  if (!message || typeof message !== "object") return [];
  const data = (message as Record<string, unknown>).data;
  if (!Array.isArray(data)) return [];
  const rows: Array<Record<string, unknown>> = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (row.service !== service || !Array.isArray(row.content)) continue;
    for (const content of row.content) {
      if (content && typeof content === "object") rows.push(content as Record<string, unknown>);
    }
  }
  return rows;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function numberOr(value: unknown, fallback: number | null): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(numeric) ? numeric : fallback;
}
