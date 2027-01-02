import { describe, expect, it } from "vitest";
import { applyQuoteMarks, changedValueKeys, heldSymbols, nextBackoffMs, shouldPoll } from "./liveUpdate";
import {
  accountActivityRequest,
  isAccountActivity,
  levelOneRequest,
  loginRequest,
  loginSucceeded,
  parseLevelOneQuotes,
  quoteMark,
  streamerInfoFromPreferences,
} from "./streamer";
import type { AccountHoldings } from "./types";

const info = {
  streamerSocketUrl: "wss://streamer.example/ws",
  schwabClientCustomerId: "customer",
  schwabClientCorrelId: "correl",
  schwabClientChannel: "N9",
  schwabClientFunctionId: "APIAPP",
};

describe("streamer messages", () => {
  it("reads streamerInfo from user preferences", () => {
    expect(
      streamerInfoFromPreferences({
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
    ).toEqual(info);
  });

  it("builds the documented LOGIN, ACCT_ACTIVITY, and LEVELONE_EQUITIES requests", () => {
    expect(loginRequest(info, "access-token", "1")).toMatchObject({
      requests: [{ service: "ADMIN", command: "LOGIN", parameters: { Authorization: "access-token" } }],
    });
    expect(accountActivityRequest(info, "2")).toMatchObject({
      requests: [{ service: "ACCT_ACTIVITY", command: "SUBS", parameters: { keys: "Account Activity", fields: "0,1,2,3" } }],
    });
    expect(levelOneRequest(info, "3", ["SPY", "AAPL"])).toMatchObject({
      requests: [{ service: "LEVELONE_EQUITIES", parameters: { keys: "SPY,AAPL", fields: "0,1,2,3,33" } }],
    });
  });

  it("accepts a successful LOGIN and merges a partial Level 1 change", () => {
    expect(
      loginSucceeded({
        response: [{ service: "ADMIN", command: "LOGIN", content: { code: 0, msg: "ok" } }],
      }),
    ).toBe(true);
    const previous = new Map([["SPY", { symbol: "SPY", bid: 500, ask: 500.1, last: 500.05, mark: 500.05 }]]);
    const quotes = parseLevelOneQuotes(
      {
        data: [{ service: "LEVELONE_EQUITIES", command: "SUBS", content: [{ key: "SPY", "33": 501.25 }] }],
      },
      previous,
    );
    expect(quotes[0]?.mark).toBe(501.25);
    expect(quotes[0]?.last).toBe(500.05);
    expect(quoteMark(quotes[0]!)).toBe(501.25);
    expect(
      isAccountActivity({
        data: [{ service: "ACCT_ACTIVITY", content: [{ seq: 1, key: "Account Activity", "2": "SUBSCRIBED" }] }],
      }),
    ).toBe(false);
    expect(
      isAccountActivity({
        data: [{ service: "ACCT_ACTIVITY", content: [{ seq: 2, key: "Account Activity", "2": "OrderFill" }] }],
      }),
    ).toBe(true);
  });
});

describe("live recompute and fallback", () => {
  const books: AccountHoldings[] = [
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
  ];

  it("reprices holdings from the mark and leaves cash alone", () => {
    const next = applyQuoteMarks(books, new Map([["SPY", { symbol: "SPY", bid: null, ask: null, last: 510, mark: 512 }]]));
    expect(next[0]?.holdings[0]?.marketValue).toBe(1024);
    expect(next[0]?.cash).toBe(100);
    expect(heldSymbols(books)).toEqual(["SPY"]);
  });

  it("polls only while the stream is not live, and backs off reconnects", () => {
    expect(shouldPoll("live")).toBe(false);
    expect(shouldPoll("polling")).toBe(true);
    expect(shouldPoll("disconnected")).toBe(true);
    expect(nextBackoffMs(0)).toBe(1000);
    expect(nextBackoffMs(3)).toBe(8000);
    expect(nextBackoffMs(8)).toBe(30_000);
  });

  it("names values that changed", () => {
    const changed = changedValueKeys(new Map([["SPY", 1000]]), new Map([["SPY", 1024], ["QQQ", 10]]));
    expect(changed).toEqual(["SPY", "QQQ"]);
  });
});
