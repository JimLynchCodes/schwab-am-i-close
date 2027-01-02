import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildAllocationReport, combineAccountBooks } from "../shared/allocation";
import { openOrderNotional } from "../shared/orders";
import { isLeveragedEtf, LEVERAGED_WARNING } from "../shared/gearedEtfs";
import { BUCKETS, CATEGORIES, CUSTOM_BUCKET_NAME, REPORT_DATE, REPORT_TITLE, REPORT_URL, presetWeights } from "../shared/buckets";
import {
  bucketFromDrafts,
  categoriesFromBucket,
  draftsFromBucket,
  serializeCustomBucket,
  validateCustomBucket,
  weightsFromBucket,
} from "../shared/customBucket";
import {
  booksForSelection,
  parseAccountSelection,
  selectAccount,
  selectAllAccounts,
  selectionStillPresent,
  serializeAccountSelection,
  showingLabel,
  type AccountSelection,
} from "../shared/accountSelection";
import {
  ACCOUNTS_STORAGE_KEY,
  BUCKET_STORAGE_KEY,
  CUSTOM_STORAGE_KEY,
  MODE_STORAGE_KEY,
  parseBucketId,
  customBucketOrFallback as fallbackBucket,
  readStoredCustomBucket,
} from "../shared/preferences";
import type { AccountHoldings, BucketId, CustomBucket, CustomCategoryDraft, HoldingsSnapshot } from "../shared/types";
import { fetchAuthStatus, fetchHoldings, logoutLive, openLiveStream, type AuthStatus, type LiveEvent } from "./api";
import { demoAccounts, demoBooks } from "./demoData";
import { changedValueKeys } from "../shared/liveUpdate";
import { closenessLabel, formatMoney, formatPct } from "./format";
import { apiUrl, defaultAppMode } from "./publicConfig";
import { readStorage, writeStorage } from "./storage";
import { readOverrides, serializeOverrides, setOverride } from "../shared/classify";
import type { ClassificationOverrides } from "../shared/types";
import { AccountNumber } from "./ui/AccountNumber";
import { BucketSelector } from "./ui/BucketSelector";
import { HoldingsTable } from "./ui/HoldingsTable";

type Mode = "demo" | "live";

export function App() {
  const [mode, setMode] = useState<Mode>(() => readMode());
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<HoldingsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<BucketId>(() => parseBucketId(readStorage(BUCKET_STORAGE_KEY)));
  const [customBucket, setCustomBucket] = useState<CustomBucket>(() =>
    fallbackBucket(readStoredCustomBucket(readStorage(CUSTOM_STORAGE_KEY))),
  );
  const [customDrafts, setCustomDrafts] = useState<CustomCategoryDraft[]>(() =>
    draftsFromBucket(fallbackBucket(readStoredCustomBucket(readStorage(CUSTOM_STORAGE_KEY)))),
  );
  const [editingCustom, setEditingCustom] = useState(false);
  const [accountSelection, setAccountSelection] = useState<AccountSelection>(() =>
    parseAccountSelection(readStorage(ACCOUNTS_STORAGE_KEY)),
  );
  const [customSavedNote, setCustomSavedNote] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<ClassificationOverrides>(() =>
    readOverrides(readStorage("am-i-close-overrides")),
  );
  const [demoState, setDemoState] = useState(() => demoBooks);
  const [liveStatus, setLiveStatus] = useState<LiveEvent["status"]>("disconnected");
  const [liveUpdatedAt, setLiveUpdatedAt] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [changedKeys, setChangedKeys] = useState<Set<string>>(() => new Set());
  const previousValues = useRef<Map<string, number>>(new Map());
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const refreshLive = useCallback(async (signal?: AbortSignal) => {
    const status = await fetchAuthStatus(signal);
    setAuth(status);
    if (!status.authenticated) {
      setLiveSnapshot(null);
      return status;
    }
    const snapshot = await fetchHoldings(signal);
    if (signal?.aborted) return status;
    setLiveSnapshot(snapshot);
    setLoadError(null);
    return status;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const error = params.get("authError");
    if (connected === "1") setMode("live");
    if (error) setAuthError(error);
    if (connected || error) {
      params.delete("connected");
      params.delete("authError");
      const next = params.toString();
      window.history.replaceState({}, "", next ? `/?${next}` : "/");
    }
  }, []);

  useEffect(() => {
    writeStorage(MODE_STORAGE_KEY, mode);
  }, [mode]);

  useEffect(() => {
    writeStorage(BUCKET_STORAGE_KEY, bucket);
  }, [bucket]);

  useEffect(() => {
    writeStorage(ACCOUNTS_STORAGE_KEY, serializeAccountSelection(accountSelection));
  }, [accountSelection]);

  useEffect(() => {
    writeStorage(CUSTOM_STORAGE_KEY, serializeCustomBucket(customBucket));
    writeStorage("am-i-close-overrides", serializeOverrides(overrides));
  }, [customBucket, overrides]);

  useEffect(() => {
    const controller = new AbortController();
    if (mode !== "live") {
      void fetchAuthStatus(controller.signal).then(setAuth).catch(() => setAuth(null));
      return () => controller.abort();
    }
    setLoading(true);
    setLoadError(null);
    void refreshLive(controller.signal)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Could not load Schwab holdings");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [mode, refreshLive]);

  const books: AccountHoldings[] = useMemo(
    () => (mode === "demo" ? demoState : (liveSnapshot?.books ?? [])),
    [mode, demoState, liveSnapshot],
  );
  const accounts = mode === "demo" ? demoAccounts : (liveSnapshot?.accounts ?? []);
  const activeSelection = selectionStillPresent(accountSelection, accounts);
  const selectedBooks = useMemo(
    () => booksForSelection(books, activeSelection),
    [activeSelection, books],
  );

  const activeCustom = fallbackBucket(customBucket);
  const categories = bucket === "custom" ? categoriesFromBucket(activeCustom) : CATEGORIES;
  const targets = bucket === "custom" ? weightsFromBucket(activeCustom) : presetWeights(bucket);

  const combined = combineAccountBooks(selectedBooks);
  const report = buildAllocationReport({
    holdings: combined.holdings,
    cash: combined.cash,
    targets,
    categories,
    overrides,
  });
  const quoteMarks: Record<string, number> = {};
  for (const holding of combined.holdings) {
    if (holding.quantity !== 0) quoteMarks[holding.symbol] = Math.abs(holding.marketValue / holding.quantity);
  }
  const openOrdersValue = openOrderNotional(combined.openOrders, quoteMarks);
  const leveragedHoldings = combined.holdings.filter((holding) => isLeveragedEtf(holding));
  const leveragedValue = leveragedHoldings.reduce((sum, holding) => sum + holding.marketValue, 0);

  useEffect(() => {
    const next = new Map<string, number>();
    for (const sleeve of report.sleeves) {
      next.set(sleeve.id, sleeve.netLiq);
      for (const position of sleeve.positions) next.set(position.holding.symbol, position.netLiq);
    }
    const first = previousValues.current.size === 0;
    const changed = changedValueKeys(previousValues.current, next);
    previousValues.current = next;
    if (first || changed.length === 0) return;
    setChangedKeys(new Set(changed));
    const timer = window.setTimeout(() => setChangedKeys(new Set()), 900);
    return () => window.clearTimeout(timer);
  }, [report]);

  useEffect(() => {
    if (mode !== "demo" || paused) return;
    const timer = window.setInterval(() => {
      setDemoState((current) => tickDemoBooks(current));
      setLiveStatus("live");
      setLiveUpdatedAt(new Date().toISOString());
    }, 1500);
    const fill = window.setInterval(() => {
      setDemoState((current) => fakeDemoFill(current));
      setLiveUpdatedAt(new Date().toISOString());
    }, 12000);
    setLiveStatus("live");
    setLiveUpdatedAt(new Date().toISOString());
    return () => {
      window.clearInterval(timer);
      window.clearInterval(fill);
    };
  }, [mode, paused]);

  useEffect(() => {
    if (mode !== "live" || !auth?.authenticated) {
      if (mode !== "demo") setLiveStatus("disconnected");
      return;
    }
    return openLiveStream((event) => {
      setLiveStatus(event.status);
      setLiveUpdatedAt(event.updatedAt);
      if (pausedRef.current || !event.snapshot) return;
      setLiveSnapshot(event.snapshot);
    });
  }, [mode, auth?.authenticated]);

  const bucketName = bucket === "custom" ? CUSTOM_BUCKET_NAME : BUCKETS[bucket].name;
  const warnings = mode === "live" ? (liveSnapshot?.warnings ?? []) : [];
  const failedBooks = selectedBooks.filter((book) => book.error);
  const hasBook = mode === "demo" || Boolean(auth?.authenticated && liveSnapshot);

  function saveCustom(): void {
    const next = bucketFromDrafts(customDrafts);
    if (!validateCustomBucket(next).ok) return;
    setCustomBucket(next);
    writeStorage(CUSTOM_STORAGE_KEY, serializeCustomBucket(next));
    setBucket("custom");
    setEditingCustom(false);
    setCustomSavedNote(true);
    setAddError(null);
  }

  function chooseAccount(hash: string): void {
    setAccountSelection(selectAccount(hash));
  }

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <h1>Schwab Am I Close</h1>
          <p className="tagline">
            See how close the selected Schwab accounts are to Conservative Growth, Aggressive Growth, or a custom
            allocation. Suggestions only — this app never places trades.
          </p>
          <p className="disclaimer">
            Conservative Growth and Aggressive Growth follow{" "}
            <a href={REPORT_URL} target="_blank" rel="noreferrer">
              {REPORT_TITLE}
            </a>{" "}
            ({REPORT_DATE}). Those weights are illustrations from that note, not a recommendation.
          </p>
        </div>
        <div className="desk-meta">
          <div className="score-card">
            <span className="pref-label">Closeness</span>
            <strong>{hasBook ? formatPct(report.closenessScore) : "—"}</strong>
            <span className="tally-note">
              {hasBook
                ? `${closenessLabel(report.closenessScore)} · ${formatMoney(report.dollarsToMove)} to move`
                : "Connect Schwab or use Demo to score a book"}
            </span>
          </div>
          <div className="live-status">
            <span className={`live-dot ${paused ? "paused" : liveStatus}`} />
            <span>{paused ? "Paused" : liveStatus === "live" ? "Live" : liveStatus === "polling" ? "Polling" : "Disconnected"}</span>
            <span className="tally-note">{liveUpdatedAt ? `Updated ${new Date(liveUpdatedAt).toLocaleTimeString()}` : "Not updated yet"}</span>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setPaused((value) => {
                  const next = !value;
                  if (!next && mode === "live") void refreshLive();
                  return next;
                });
              }}
            >
              {paused ? "Resume" : "Pause"}
            </button>
          </div>
          <div className="top-controls">
            <div className="mode" role="group" aria-label="Data source">
              <button type="button" className={mode === "demo" ? "on" : ""} onClick={() => setMode("demo")}>
                Demo
              </button>
              <button type="button" className={mode === "live" ? "on" : ""} onClick={() => setMode("live")}>
                Schwab
              </button>
            </div>
            {mode === "live" && auth?.authenticated ? (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  void logoutLive()
                    .then(() => refreshLive())
                    .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Could not sign out"));
                }}
              >
                Sign out
              </button>
            ) : null}
            {mode === "live" ? (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setLoading(true);
                  void refreshLive()
                    .catch((error: unknown) =>
                      setLoadError(error instanceof Error ? error.message : "Could not load Schwab holdings"),
                    )
                    .finally(() => setLoading(false));
                }}
              >
                Refresh
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {mode === "demo" ? (
        <p className="banner">Demo mode is a fake two-account book. Nothing is sent to Schwab.</p>
      ) : null}
      {authError ? <p className="banner danger">{authError}</p> : null}
      {loadError ? <p className="banner danger">{loadError}</p> : null}

      {mode === "live" && !auth?.authenticated ? (
        <section className="panel connect-panel">
          <h2>Connect Schwab</h2>
          <p>
            The browser never sees the app secret or the OAuth tokens. Sign in on Schwab, then this page reads
            positions only.
          </p>
          {auth && !auth.configured ? (
            <p className="banner danger">
              Live login is missing {(auth.missing ?? []).join(", ") || "Schwab credentials"}. Demo mode does not need
              them.
            </p>
          ) : (
            <a className="connect" href={apiUrl("/api/auth/login")}>
              Connect Schwab
            </a>
          )}
        </section>
      ) : null}

      {mode === "live" && loading ? <p className="banner">Loading holdings…</p> : null}

      {(mode === "demo" || auth?.authenticated) && (
        <>
          <section className="panel">
            <div className="section-head">
              <h2>Allocation bucket</h2>
              <p>All three buckets stay visible. Select a card to measure the book against that target.</p>
            </div>
            <BucketSelector
              bucket={bucket}
              customBucket={activeCustom}
              drafts={customDrafts}
              editing={editingCustom}
              savedNote={customSavedNote}
              addError={addError}
              onSelect={(next) => {
                setBucket(next);
                if (next !== "custom") setEditingCustom(false);
              }}
              onEdit={() => {
                setCustomDrafts(draftsFromBucket(activeCustom));
                setEditingCustom(true);
                setCustomSavedNote(false);
                setAddError(null);
              }}
              onCancelEdit={() => {
                setCustomDrafts(draftsFromBucket(activeCustom));
                setEditingCustom(false);
                setAddError(null);
              }}
              onDraftsChange={(drafts) => {
                setCustomSavedNote(false);
                setCustomDrafts(drafts);
              }}
              onSave={saveCustom}
              onAddError={setAddError}
            />
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>Accounts</h2>
              <p>Choose All accounts, or one account. A single account shows only its own positions and totals.</p>
            </div>
            <div className="account-filter" role="radiogroup" aria-label="Account selection">
              <button
                type="button"
                role="radio"
                aria-checked={activeSelection === "all"}
                className={activeSelection === "all" ? "chip on" : "chip"}
                onClick={() => setAccountSelection(selectAllAccounts())}
              >
                {activeSelection === "all" ? <span aria-hidden="true">✓ </span> : null}
                All
              </button>
              {accounts.map((account) => {
                const on = activeSelection === account.hashValue;
                return (
                  <div key={account.hashValue} className={on ? "chip on" : "chip"}>
                    <AccountNumber accountNumber={account.accountNumber} />
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className="chip-select"
                      onClick={() => chooseAccount(account.hashValue)}
                    >
                      {on ? <span aria-hidden="true">✓ </span> : null}
                      {account.nickname ?? "Select"}
                      {account.type ? ` · ${account.type}` : ""}
                    </button>
                  </div>
                );
              })}
            </div>
            {failedBooks.map((book) => (
              <p key={book.account.hashValue} className="banner danger account-error">
                <AccountNumber accountNumber={book.account.accountNumber} />
                <span>: {book.error}</span>
              </p>
            ))}
            {warnings.map((warning) => (
              <p key={warning} className="banner">
                {warning}
              </p>
            ))}
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>
                {bucketName} · {formatMoney(report.totalValue)}
              </h2>
              <p className="showing-label">{showingLabel(activeSelection, accounts)}</p>
              <p>
                Net liq is long market value plus cash plus short market value. Short market value is negative, so the
                total is longs + cash − short liability. Percents use that net liq. Shorts, Other, and cash have a 0%
                target. Open orders are shown separately and are not part of net liq. Tickers inside a category are
                alternatives, not a stack. A custom bucket only maps the categories it still includes.
              </p>
            </div>
            <div className="summary-grid">
              <div>
                <span className="pref-label">Long market value</span>
                <strong>{formatMoney(report.longMarketValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Short market value</span>
                <strong>{formatMoney(report.shortMarketValue)}</strong>
                <span className="tally-note">Effective {formatMoney(report.effectiveShortExposure)}</span>
              </div>
              <div>
                <span className="pref-label">Open orders</span>
                <strong>{formatMoney(openOrdersValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Cash</span>
                <strong>{formatMoney(report.cashValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Mapped</span>
                <strong>{formatMoney(report.mappedValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Other / unmapped</span>
                <strong>{formatMoney(report.otherValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Closeness</span>
                <strong>{formatPct(report.closenessScore)}</strong>
              </div>
            </div>
            {leveragedHoldings.length > 0 ? (
              <p className="banner leverage-warning" title={LEVERAGED_WARNING}>
                Leveraged ETFs: {leveragedHoldings.map((holding) => holding.symbol).join(", ")} · combined{" "}
                {formatMoney(leveragedValue)}. {LEVERAGED_WARNING}
              </p>
            ) : null}
            <HoldingsTable
              report={report}
              categories={categories}
              changedKeys={changedKeys}
              onOverride={(symbol, categoryId) => {
                setOverrides((current) => {
                  const next = setOverride(current, symbol, categoryId);
                  writeStorage("am-i-close-overrides", serializeOverrides(next));
                  return next;
                });
              }}
            />
            <p className="disclaimer">
              Amount over/under is current net liq minus target net liq. A position's target is its category target split
              in proportion to that position's current share of the category. This app does not place, replace, or cancel
              orders.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function tickDemoBooks(books: AccountHoldings[]): AccountHoldings[] {
  return books.map((book) => ({
    ...book,
    holdings: book.holdings.map((holding) => {
      const drift = 1 + (Math.random() - 0.5) * 0.004;
      const price = holding.quantity === 0 ? 0 : holding.marketValue / holding.quantity;
      return { ...holding, marketValue: Math.round(holding.quantity * price * drift * 100) / 100 };
    }),
  }));
}

function fakeDemoFill(books: AccountHoldings[]): AccountHoldings[] {
  return books.map((book, index) => {
    if (index !== 0) return book;
    return {
      ...book,
      holdings: book.holdings.map((holding) =>
        holding.symbol === "SPY"
          ? { ...holding, quantity: holding.quantity + 1, marketValue: holding.marketValue + holding.marketValue / holding.quantity }
          : holding,
      ),
    };
  });
}

function readMode(): Mode {
  const saved = readStorage(MODE_STORAGE_KEY);
  if (saved === "live" || saved === "demo") return saved;
  return defaultAppMode();
}
