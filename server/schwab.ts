import { accountProfileFromSchwab, labelAccounts, type AccountNumberRow } from "../shared/accounts";
import {
  applyQuotesToHoldings,
  extractRawPositions,
  holdingsFromSchwabAccount,
  symbolsMissingMarketValue,
} from "../shared/holdings";
import { RequestPacer } from "../shared/rateLimit";
import { openOrdersFromSchwab } from "../shared/orders";
import type { AccountHoldings, AccountSummary, HoldingsSnapshot, OpenOrder } from "../shared/types";
import type { AppConfig } from "./env";
import { buildAuthorizeUrl } from "./oauth";
import { TokenStore, refreshExpiresAt, type StoredTokens } from "./tokens";

const QUOTE_BATCH = 50;
const ACCESS_REFRESH_BUFFER_MS = 90_000;

export class SchwabRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SchwabRequestError";
  }
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
}

export class SchwabClient {
  private readonly store: TokenStore;
  private readonly readPacer: RequestPacer;
  private refreshing: Promise<void> | null = null;
  private accountCache: { at: number; rows: AccountSummary[] } | null = null;

  constructor(private readonly config: AppConfig) {
    this.store = new TokenStore(config.tokenStorePath);
    this.readPacer = this.createPacer(0);
  }

  authStatus(): {
    configured: boolean;
    missing: string[];
    authenticated: boolean;
    accessExpiresAt: number | null;
    refreshExpiresAt: number | null;
  } {
    const tokens = this.store.load();
    return {
      configured: this.config.missingLive.length === 0,
      missing: this.config.missingLive,
      authenticated: tokens != null,
      accessExpiresAt: tokens?.accessExpiresAt ?? null,
      refreshExpiresAt: tokens ? refreshExpiresAt(tokens) : null,
    };
  }

  authorizationUrl(state: string): string {
    return buildAuthorizeUrl({
      authBaseUrl: this.config.authBaseUrl,
      clientId: this.config.clientId,
      redirectUri: this.config.callbackUrl,
      state,
    });
  }

  async exchangeCode(code: string): Promise<void> {
    const payload = await this.tokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: this.config.callbackUrl,
    });
    this.persistTokenResponse(payload, null);
  }

  logout(): void {
    this.store.clear();
    this.accountCache = null;
  }

  async accessToken(): Promise<string> {
    await this.ensureFreshAccessToken();
    const tokens = this.store.load();
    if (!tokens) throw new SchwabRequestError("Not signed in to Schwab", 401);
    return tokens.accessToken;
  }

  async userPreference(): Promise<unknown> {
    const response = await this.request(`${this.config.traderBaseUrl}/userPreference`, { method: "GET" });
    if (!response.ok) {
      throw new SchwabRequestError(await this.readErrorMessage(response), response.status);
    }
    return response.json();
  }

  async holdingsSnapshot(accountHash?: string): Promise<HoldingsSnapshot> {
    const accounts = await this.listAccounts();
    const selected = accountHash ? accounts.filter((account) => account.hashValue === accountHash) : accounts;
    if (accountHash && selected.length === 0) {
      throw new SchwabRequestError("Unknown account", 404);
    }
    const warnings: string[] = [];
    const books: AccountHoldings[] = new Array(selected.length);
    await Promise.all(
      selected.map(async (account, index) => {
        try {
          const loaded = await this.loadAccountHoldings(account);
          books[index] = loaded.book;
          warnings.push(...loaded.warnings);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not load holdings";
          warnings.push(`${account.label}: ${message}`);
          books[index] = {
            account,
            cash: 0,
            holdings: [],
            openOrders: [],
            error: message,
          };
        }
      }),
    );
    const tokens = this.store.load();
    if (tokens && refreshExpiresAt(tokens) - Date.now() < 24 * 60 * 60 * 1000) {
      warnings.push("The Schwab refresh token expires within 24 hours. Sign in again to keep access.");
    }
    return {
      accounts,
      books,
      warnings,
      fetchedAt: new Date().toISOString(),
    };
  }

  private async loadAccountHoldings(
    account: AccountSummary,
  ): Promise<{ book: AccountHoldings; warnings: string[] }> {
    const url = `${this.config.traderBaseUrl}/accounts/${encodeURIComponent(account.hashValue)}?fields=positions`;
    const response = await this.request(url, { method: "GET" });
    if (!response.ok) {
      throw new SchwabRequestError(await this.readErrorMessage(response), response.status);
    }
    const body = (await response.json()) as unknown;
    const profile = accountProfileFromSchwab(body);
    const labeled: AccountSummary = {
      ...account,
      type: profile.type,
      nickname: profile.nickname,
    };
    const parsed = holdingsFromSchwabAccount(body, labeled);
    if (!parsed) {
      throw new SchwabRequestError("Account payload did not include positions", 502);
    }
    const warnings: string[] = [];
    let holdings = parsed.holdings;
    const missing = symbolsMissingMarketValue(extractRawPositions(body));
    if (missing.length > 0) {
      try {
        const quotes = await this.getQuotes(missing);
        holdings = applyQuotesToHoldings(holdings, quotes);
      } catch (error) {
        warnings.push(
          `${labeled.label}: quotes failed (${error instanceof Error ? error.message : "unknown error"}). Positions without a market value stay at $0 until a quote is available.`,
        );
      }
    }
    let openOrders: OpenOrder[] = [];
    try {
      openOrders = await this.loadOpenOrders(labeled.hashValue);
    } catch (error) {
      warnings.push(
        `${labeled.label}: open orders failed (${error instanceof Error ? error.message : "unknown error"}). The open-order total stays at $0 until orders can be read.`,
      );
    }
    return {
      book: {
        account: labeled,
        cash: parsed.cash,
        holdings,
        openOrders,
        error: null,
      },
      warnings,
    };
  }

  private async loadOpenOrders(accountHash: string): Promise<OpenOrder[]> {
    const to = new Date();
    const from = new Date(to.getTime() - 59 * 24 * 60 * 60 * 1000);
    const params = new URLSearchParams({
      fromEnteredTime: from.toISOString(),
      toEnteredTime: to.toISOString(),
      maxResults: "3000",
    });
    const url = `${this.config.traderBaseUrl}/accounts/${encodeURIComponent(accountHash)}/orders?${params.toString()}`;
    const response = await this.request(url, { method: "GET" });
    if (!response.ok) {
      throw new SchwabRequestError(await this.readErrorMessage(response), response.status);
    }
    return openOrdersFromSchwab(await response.json(), accountHash);
  }

  private async listAccounts(): Promise<AccountSummary[]> {
    if (this.accountCache && Date.now() - this.accountCache.at < 30_000) return this.accountCache.rows;
    const response = await this.request(`${this.config.traderBaseUrl}/accounts/accountNumbers`, { method: "GET" });
    if (!response.ok) {
      throw new SchwabRequestError(await this.readErrorMessage(response), response.status);
    }
    const body = (await response.json()) as unknown;
    if (!Array.isArray(body)) throw new SchwabRequestError("Account list was not an array", 502);
    const rows: AccountNumberRow[] = [];
    for (const item of body) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const accountNumber = record.accountNumber == null ? "" : String(record.accountNumber);
      const hashValue = record.hashValue == null ? "" : String(record.hashValue);
      if (!accountNumber || !hashValue) continue;
      rows.push({ accountNumber, hashValue });
    }
    const labeled = labelAccounts(rows);
    this.accountCache = { at: Date.now(), rows: labeled };
    return labeled;
  }

  private async getQuotes(symbols: string[]): Promise<Record<string, number>> {
    const merged: Record<string, number> = {};
    for (let index = 0; index < symbols.length; index += QUOTE_BATCH) {
      const batch = symbols.slice(index, index + QUOTE_BATCH);
      const symbolsQuery = batch.map((symbol) => encodeURIComponent(symbol)).join(",");
      const response = await this.request(
        `${this.config.marketDataBaseUrl}/quotes?symbols=${symbolsQuery}&fields=quote&indicative=false`,
        { method: "GET" },
      );
      if (!response.ok) {
        throw new SchwabRequestError(await this.readErrorMessage(response), response.status);
      }
      Object.assign(merged, marksFromSchwabQuoteResponse(await response.json()));
    }
    return merged;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    let attempt = 0;
    for (;;) {
      await this.ensureFreshAccessToken();
      const tokens = this.store.load();
      if (!tokens) throw new SchwabRequestError("Not signed in to Schwab", 401);
      let response: Response;
      try {
        response = await this.readPacer.schedule(() => this.fetchWithToken(url, init, tokens.accessToken));
      } catch (error) {
        throw new SchwabRequestError(this.redact(errorText(error)), 0);
      }
      if (response.status === 401 && attempt < 1) {
        await this.forceRefresh();
        attempt += 1;
        continue;
      }
      if (response.status === 429 && attempt < 2) {
        const retryAfter = Number(response.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 60_000) : 5_000;
        await delay(waitMs);
        attempt += 1;
        continue;
      }
      return response;
    }
  }

  private async fetchWithToken(url: string, init: RequestInit, accessToken: string): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    headers.set("Accept", "application/json");
    return fetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(25_000),
    });
  }

  private async ensureFreshAccessToken(): Promise<void> {
    const tokens = this.store.load();
    if (!tokens) throw new SchwabRequestError("Not signed in to Schwab", 401);
    if (tokens.accessExpiresAt - Date.now() > ACCESS_REFRESH_BUFFER_MS) return;
    await this.forceRefresh();
  }

  private async forceRefresh(): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = this.refresh().finally(() => {
        this.refreshing = null;
      });
    }
    await this.refreshing;
  }

  private async refresh(): Promise<void> {
    const existing = this.store.load();
    if (!existing) throw new SchwabRequestError("Not signed in to Schwab", 401);
    const payload = await this.tokenRequest({
      grant_type: "refresh_token",
      refresh_token: existing.refreshToken,
    });
    this.persistTokenResponse(payload, existing);
  }

  private async tokenRequest(fields: Record<string, string>): Promise<TokenResponse> {
    const body = new URLSearchParams(fields);
    const response = await this.readPacer.schedule(() =>
      fetch(`${this.config.authBaseUrl}/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body,
        signal: AbortSignal.timeout(25_000),
      }),
    );
    if (!response.ok) {
      const message = await this.readErrorMessage(response);
      if (response.status === 400 || response.status === 401) {
        if (fields.grant_type === "refresh_token") this.store.clear();
        throw new SchwabRequestError(message || "Schwab rejected the token request. Sign in again.", 401);
      }
      throw new SchwabRequestError(message || "Token request failed", response.status);
    }
    return (await response.json()) as TokenResponse;
  }

  private persistTokenResponse(payload: TokenResponse, previous: StoredTokens | null): void {
    if (!payload.access_token || typeof payload.expires_in !== "number" || !Number.isFinite(payload.expires_in)) {
      throw new SchwabRequestError("Schwab token response was missing access_token or expires_in", 502);
    }
    const refreshToken = payload.refresh_token || previous?.refreshToken;
    if (!refreshToken) {
      throw new SchwabRequestError("Schwab token response was missing a refresh token", 502);
    }
    const now = Date.now();
    const refreshRotated = previous != null && refreshToken !== previous.refreshToken;
    this.store.save({
      accessToken: payload.access_token,
      refreshToken,
      accessExpiresAt: now + payload.expires_in * 1000,
      refreshObtainedAt: previous == null || refreshRotated ? now : previous.refreshObtainedAt,
      scope: payload.scope ?? previous?.scope,
      tokenType: payload.token_type ?? previous?.tokenType,
    });
  }

  private async readErrorMessage(response: Response): Promise<string> {
    const text = await response.text();
    if (!text) return `Schwab responded HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(text) as {
        message?: string;
        error?: string;
        error_description?: string;
        errors?: string[];
      };
      const parts = [parsed.message, parsed.error_description, parsed.error, ...(parsed.errors ?? [])].filter(
        (part): part is string => typeof part === "string" && part.length > 0,
      );
      if (parts.length > 0) return this.redact(parts.join("; ").slice(0, 400));
    } catch {
      // Schwab sometimes returns an empty or plain-text body.
    }
    return this.redact(text.slice(0, 300));
  }

  private redact(text: string): string {
    const tokens = this.store.load();
    let out = text;
    const secrets = [tokens?.accessToken, tokens?.refreshToken, this.config.clientSecret, this.config.clientId];
    for (const secret of secrets) {
      if (secret && secret.length > 0) out = out.split(secret).join("[redacted]");
    }
    return out;
  }

  private createPacer(minIntervalMs = this.config.minIntervalMs): RequestPacer {
    return new RequestPacer({
      maxPerWindow: this.config.maxPerMinute,
      windowMs: 60_000,
      minIntervalMs,
    });
  }
}

function marksFromSchwabQuoteResponse(body: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!body || typeof body !== "object") return out;
  for (const [symbol, value] of Object.entries(body as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const record = value as Record<string, unknown>;
    const quote = record.quote && typeof record.quote === "object" ? (record.quote as Record<string, unknown>) : record;
    const mark = firstNumber(quote.mark, quote.lastPrice, quote.closePrice, midpoint(quote.bidPrice, quote.askPrice));
    if (mark != null) out[symbol.toUpperCase()] = mark;
  }
  return out;
}

function firstNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const numeric = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (Number.isFinite(numeric)) return numeric;
  }
  return null;
}

function midpoint(bid: unknown, ask: unknown): number | null {
  const left = firstNumber(bid);
  const right = firstNumber(ask);
  if (left == null || right == null) return null;
  return (left + right) / 2;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return "The request to Schwab timed out.";
    }
    return error.message;
  }
  return "Request to Schwab failed.";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
