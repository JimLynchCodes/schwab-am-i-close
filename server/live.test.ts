import { afterEach, describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import { LiveHub } from "./live";
import type { SchwabClient } from "./schwab";
import type { HoldingsSnapshot } from "../shared/types";

class FakeSocket {
  static instances: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  private readonly listeners = new Map<string, Array<(event: { data?: string }) => void>>();

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.emit("open");
    });
  }

  addEventListener(type: string, listener: (event: { data?: string }) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit("close");
  }

  emit(type: string, data?: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data });
  }
}

const snapshot: HoldingsSnapshot = {
  accounts: [{ hashValue: "a", accountNumber: "10004821", label: "Account: ••••••••" }],
  books: [
    {
      account: { hashValue: "a", accountNumber: "10004821", label: "Account: ••••••••" },
      cash: 100,
      openOrders: [],
      error: null,
      holdings: [
        {
          symbol: "SPY",
          description: "SPY",
          assetType: "COLLECTIVE_INVESTMENT",
          quantity: 2,
          marketValue: 1000,
          accountHash: "a",
          accountLabel: "Account: ••••••••",
        },
      ],
    },
  ],
  warnings: [],
  fetchedAt: "2026-12-31T00:00:00.000Z",
};

function fakeClient(holdingsSnapshot: () => Promise<HoldingsSnapshot>): SchwabClient {
  return {
    accessToken: async () => "access-token",
    userPreference: async () => ({
      streamerInfo: [
        {
          streamerSocketUrl: "wss://streamer.example/ws",
          schwabClientCustomerId: "customer",
          schwabClientCorrelId: "correl",
          schwabClientChannel: "N9",
          schwabClientFunctionId: "APIAPP",
        },
      ],
    }),
    holdingsSnapshot,
  } as unknown as SchwabClient;
}

function fakeResponse(events: string[]): Response {
  return {
    write(chunk: string) {
      events.push(chunk);
      return true;
    },
  } as unknown as Response;
}

function statuses(events: string[]): string[] {
  return events
    .map((chunk) => {
      const line = chunk.trim().replace(/^data: /, "");
      return (JSON.parse(line) as { status: string }).status;
    });
}

describe("live hub fallback", () => {
  const original = globalThis.WebSocket;

  afterEach(() => {
    globalThis.WebSocket = original;
    FakeSocket.instances = [];
    vi.useRealTimers();
  });

  it("does not poll while the stream is live, and polls only after it drops", async () => {
    vi.useFakeTimers();
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
    let fetches = 0;
    const hub = new LiveHub(
      fakeClient(async () => {
        fetches += 1;
        return snapshot;
      }),
      1000,
      50,
    );
    const events: string[] = [];
    hub.addClient(fakeResponse(events));
    await vi.waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    const socket = FakeSocket.instances[0]!;
    socket.emit(
      "message",
      JSON.stringify({ response: [{ service: "ADMIN", command: "LOGIN", content: { code: 0, msg: "ok" } }] }),
    );
    await vi.waitFor(() => expect(statuses(events)).toContain("live"));
    const fetchesWhileLive = fetches;
    await vi.advanceTimersByTimeAsync(3500);
    expect(fetches).toBe(fetchesWhileLive);
    expect(statuses(events).at(-1)).toBe("live");

    socket.close();
    await vi.waitFor(() => expect(statuses(events)).toContain("polling"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetches).toBeGreaterThan(fetchesWhileLive);

    await vi.waitFor(() => expect(FakeSocket.instances.length).toBeGreaterThan(1));
    const next = FakeSocket.instances.at(-1)!;
    next.emit(
      "message",
      JSON.stringify({ response: [{ service: "ADMIN", command: "LOGIN", content: { code: 0, msg: "ok" } }] }),
    );
    await vi.waitFor(() => expect(statuses(events).at(-1)).toBe("live"));
    const fetchesAfterReconnect = fetches;
    await vi.advanceTimersByTimeAsync(3500);
    expect(fetches).toBe(fetchesAfterReconnect);
    hub.stop();
  });
});
