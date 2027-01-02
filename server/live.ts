import type { Response } from "express";
import {
  accountActivityRequest,
  isAccountActivity,
  levelOneRequest,
  loginDenied,
  loginRequest,
  loginSucceeded,
  parseLevelOneQuotes,
  streamerInfoFromPreferences,
  type LevelOneQuote,
  type StreamerInfo,
} from "../shared/streamer";
import { applyQuoteMarks, heldSymbols, nextBackoffMs, shouldPoll, type LiveStatus } from "../shared/liveUpdate";
import type { HoldingsSnapshot } from "../shared/types";
import type { SchwabClient } from "./schwab";

export interface LiveEvent {
  status: LiveStatus;
  updatedAt: string;
  snapshot: HoldingsSnapshot | null;
  reason: string | null;
}

export class LiveHub {
  private readonly clients = new Set<Response>();
  private socket: WebSocket | null = null;
  private info: StreamerInfo | null = null;
  private status: LiveStatus = "disconnected";
  private snapshot: HoldingsSnapshot | null = null;
  private quotes = new Map<string, LevelOneQuote>();
  private symbols: string[] = [];
  private requestId = 1;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private throttleTimer: ReturnType<typeof setTimeout> | null = null;
  private activityTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private connecting = false;

  constructor(
    private readonly schwab: SchwabClient,
    private readonly pollIntervalMs: number,
    private readonly throttleMs: number,
  ) {}

  addClient(res: Response): void {
    this.clients.add(res);
    this.write(res, this.event(null));
    if (this.stopped) this.start();
  }

  removeClient(res: Response): void {
    this.clients.delete(res);
    if (this.clients.size === 0) this.stop();
  }

  start(): void {
    this.stopped = false;
    void this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.closeSocket();
    this.setStatus("disconnected", "Live updates stopped.");
  }

  private async connect(): Promise<void> {
    if (this.stopped || this.connecting) return;
    this.connecting = true;
    this.closeSocket();
    try {
      const token = await this.schwab.accessToken();
      const info = streamerInfoFromPreferences(await this.schwab.userPreference());
      if (!info) throw new Error("User preferences did not include streamer connection info.");
      this.info = info;
      await this.openSocket(info, token);
      this.reconnectAttempt = 0;
      this.stopPolling();
      this.setStatus("live", null);
      await this.refreshSnapshot("Connected to the Schwab stream.");
      this.subscribeQuotes();
    } catch (error) {
      this.closeSocket();
      this.setStatus("polling", error instanceof Error ? error.message : "Streamer unavailable.");
      this.startPolling();
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private openSocket(info: StreamerInfo, token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(info.streamerSocketUrl);
      this.socket = socket;
      let settled = false;
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        reject(new Error(message));
      };
      socket.addEventListener("open", () => {
        socket.send(JSON.stringify(loginRequest(info, token, this.nextRequestId())));
      });
      socket.addEventListener("message", (event) => {
        const message = parseMessage(event.data);
        if (!settled) {
          if (loginSucceeded(message)) {
            settled = true;
            socket.send(JSON.stringify(accountActivityRequest(info, this.nextRequestId())));
            resolve();
            return;
          }
          if (loginDenied(message)) {
            fail("Streamer login was denied. The access token may need a refresh.");
            return;
          }
        }
        this.onMessage(message);
      });
      socket.addEventListener("close", () => {
        if (this.socket !== socket) return;
        if (!settled) fail("Streamer connection closed before login.");
        else this.onDisconnect("Streamer disconnected.");
      });
      socket.addEventListener("error", () => {
        if (!settled) fail("Streamer connection failed.");
      });
    });
  }

  private onMessage(message: unknown): void {
    if (this.status !== "live") return;
    const quotes = parseLevelOneQuotes(message, this.quotes);
    if (quotes.length > 0) {
      for (const quote of quotes) this.quotes.set(quote.symbol, quote);
      this.scheduleBroadcast();
    }
    if (isAccountActivity(message)) this.scheduleActivityRefresh();
  }

  private onDisconnect(reason: string): void {
    if (this.stopped) return;
    this.closeSocket();
    this.setStatus("polling", reason);
    this.startPolling();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const wait = nextBackoffMs(this.reconnectAttempt);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, wait);
  }

  private startPolling(): void {
    if (this.pollTimer || !shouldPoll(this.status)) return;
    void this.refreshSnapshot("Polling positions while the stream is unavailable.");
    this.pollTimer = setInterval(() => {
      if (!shouldPoll(this.status)) {
        this.stopPolling();
        return;
      }
      void this.refreshSnapshot("Polling positions while the stream is unavailable.");
    }, this.pollIntervalMs);
  }

  private stopPolling(): void {
    if (!this.pollTimer) return;
    clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private scheduleActivityRefresh(): void {
    if (this.activityTimer) return;
    this.activityTimer = setTimeout(() => {
      this.activityTimer = null;
      void this.refreshSnapshot("Account activity changed positions.");
    }, 400);
  }

  private async refreshSnapshot(reason: string): Promise<void> {
    try {
      const snapshot = await this.schwab.holdingsSnapshot();
      this.snapshot = {
        ...snapshot,
        books: applyQuoteMarks(snapshot.books, this.quotes),
      };
      this.subscribeQuotes();
      this.broadcast(reason);
    } catch (error) {
      this.broadcast(error instanceof Error ? error.message : "Could not refresh holdings.");
    }
  }

  private subscribeQuotes(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN || !this.info || !this.snapshot) return;
    const symbols = heldSymbols(this.snapshot.books);
    if (symbols.join(",") === this.symbols.join(",")) return;
    this.symbols = symbols;
    if (symbols.length === 0) return;
    this.socket.send(JSON.stringify(levelOneRequest(this.info, this.nextRequestId(), symbols)));
  }

  private scheduleBroadcast(): void {
    if (this.throttleTimer) return;
    this.throttleTimer = setTimeout(() => {
      this.throttleTimer = null;
      if (this.snapshot) {
        this.snapshot = { ...this.snapshot, books: applyQuoteMarks(this.snapshot.books, this.quotes), fetchedAt: new Date().toISOString() };
      }
      this.broadcast(null);
    }, this.throttleMs);
  }

  private setStatus(status: LiveStatus, reason: string | null): void {
    this.status = status;
    this.broadcast(reason);
  }

  private broadcast(reason: string | null): void {
    const event = this.event(reason);
    for (const client of this.clients) this.write(client, event);
  }

  private event(reason: string | null): LiveEvent {
    return {
      status: this.status,
      updatedAt: this.snapshot?.fetchedAt ?? new Date().toISOString(),
      snapshot: this.snapshot,
      reason,
    };
  }

  private write(res: Response, event: LiveEvent): void {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }

  private closeSocket(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private clearTimers(): void {
    this.stopPolling();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.throttleTimer) clearTimeout(this.throttleTimer);
    if (this.activityTimer) clearTimeout(this.activityTimer);
    this.reconnectTimer = null;
    this.throttleTimer = null;
    this.activityTimer = null;
  }

  private nextRequestId(): string {
    const id = String(this.requestId);
    this.requestId += 1;
    return id;
  }
}

function parseMessage(data: unknown): unknown {
  if (typeof data !== "string") return null;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
}
