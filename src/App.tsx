import { useCallback, useEffect, useMemo, useState } from "react";
import { buildAllocationReport, combineAccountBooks, validateCustomWeights } from "../shared/allocation";
import {
  BUCKETS,
  CATEGORIES,
  CUSTOM_BUCKET_NAME,
  REPORT_DATE,
  REPORT_TITLE,
  REPORT_URL,
  cloneWeights,
  presetWeights,
} from "../shared/buckets";
import {
  ACCOUNTS_STORAGE_KEY,
  BUCKET_STORAGE_KEY,
  CUSTOM_STORAGE_KEY,
  MODE_STORAGE_KEY,
  customWeightsOrFallback,
  parseAccountSelection,
  parseBucketId,
  readCustomWeights,
  serializeCustomWeights,
} from "../shared/preferences";
import type { AccountHoldings, BucketId, HoldingsSnapshot, TargetWeights } from "../shared/types";
import { fetchAuthStatus, fetchHoldings, logoutLive, type AuthStatus } from "./api";
import { demoAccounts, demoBooks } from "./demoData";
import { closenessLabel, formatDriftPct, formatMoney, formatPct, formatSignedMoney } from "./format";
import { apiUrl, defaultAppMode } from "./publicConfig";
import { readStorage, writeStorage } from "./storage";

type Mode = "demo" | "live";

export function App() {
  const [mode, setMode] = useState<Mode>(() => readMode());
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<HoldingsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<BucketId>(() => parseBucketId(readStorage(BUCKET_STORAGE_KEY)));
  const [customWeights, setCustomWeights] = useState<TargetWeights>(() =>
    readCustomWeights(readStorage(CUSTOM_STORAGE_KEY)),
  );
  const [customDraft, setCustomDraft] = useState<Record<string, string>>(() =>
    draftFromWeights(readCustomWeights(readStorage(CUSTOM_STORAGE_KEY))),
  );
  const [accountSelection, setAccountSelection] = useState<"all" | string[]>(() =>
    parseAccountSelection(readStorage(ACCOUNTS_STORAGE_KEY)),
  );
  const [customSavedNote, setCustomSavedNote] = useState(false);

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
    writeStorage(ACCOUNTS_STORAGE_KEY, accountSelection === "all" ? "all" : JSON.stringify(accountSelection));
  }, [accountSelection]);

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
    () => (mode === "demo" ? demoBooks : (liveSnapshot?.books ?? [])),
    [mode, liveSnapshot],
  );
  const accounts = mode === "demo" ? demoAccounts : (liveSnapshot?.accounts ?? []);
  const selectedBooks = useMemo(() => {
    if (accountSelection === "all") return books;
    const allowed = new Set(accountSelection);
    return books.filter((book) => allowed.has(book.account.hashValue));
  }, [accountSelection, books]);

  const customCheck = validateCustomWeights(weightsFromDraft(customDraft));
  const targets =
    bucket === "custom"
      ? customCheck.ok
        ? cloneWeights(weightsFromDraft(customDraft))
        : customWeightsOrFallback(customWeights)
      : presetWeights(bucket);

  const combined = combineAccountBooks(selectedBooks);
  const report = buildAllocationReport({
    holdings: combined.holdings,
    cash: combined.cash,
    targets,
  });

  const bucketName = bucket === "custom" ? CUSTOM_BUCKET_NAME : BUCKETS[bucket].name;
  const warnings = mode === "live" ? (liveSnapshot?.warnings ?? []) : [];
  const failedBooks = selectedBooks.filter((book) => book.error);
  const hasBook = mode === "demo" || Boolean(auth?.authenticated && liveSnapshot);
  const customDraftDiffers =
    bucket === "custom" &&
    CATEGORIES.some((category) => Number(customDraft[category.id]) !== (targets[category.id] ?? 0));

  function saveCustom(): void {
    const next = weightsFromDraft(customDraft);
    const check = validateCustomWeights(next);
    if (!check.ok) return;
    const cloned = cloneWeights(next);
    setCustomWeights(cloned);
    writeStorage(CUSTOM_STORAGE_KEY, serializeCustomWeights(cloned));
    setBucket("custom");
    setCustomSavedNote(true);
  }

  function toggleAccount(hash: string): void {
    setAccountSelection((current) => {
      const allHashes = accounts.map((account) => account.hashValue);
      if (current === "all") return [hash];
      const next = current.includes(hash) ? current.filter((item) => item !== hash) : [...current, hash];
      if (next.length === 0 || next.length === allHashes.length) return "all";
      return next;
    });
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
              <p>Pick the target this book is measured against.</p>
            </div>
            <div className="bucket-row" role="group" aria-label="Allocation bucket">
              <button
                type="button"
                className={bucket === "conservative" ? "bucket on" : "bucket"}
                onClick={() => setBucket("conservative")}
              >
                Conservative Growth
              </button>
              <button
                type="button"
                className={bucket === "aggressive" ? "bucket on" : "bucket"}
                onClick={() => setBucket("aggressive")}
              >
                Aggressive Growth
              </button>
              <button
                type="button"
                className={bucket === "custom" ? "bucket on" : "bucket"}
                onClick={() => setBucket("custom")}
              >
                Custom
              </button>
            </div>
            {bucket === "custom" ? (
              <div className="custom-editor">
                <p>
                  Set a target percent for each category. The thirteen numbers must sum to 100%. Saved in this browser
                  only.
                </p>
                <div className="custom-grid">
                  {CATEGORIES.map((category) => (
                    <label key={category.id} className="custom-field">
                      <span>{category.name}</span>
                      <input
                        inputMode="decimal"
                        value={customDraft[category.id] ?? ""}
                        onChange={(event) => {
                          setCustomSavedNote(false);
                          setCustomDraft((current) => ({ ...current, [category.id]: event.target.value }));
                        }}
                      />
                    </label>
                  ))}
                </div>
                <div className="custom-actions">
                  <span className={customCheck.ok ? "sum ok" : "sum bad"}>Sum {customCheck.sum}%</span>
                  <button type="button" onClick={saveCustom} disabled={!customCheck.ok}>
                    Save custom targets
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      const next = presetWeights("conservative");
                      setCustomDraft(draftFromWeights(next));
                    }}
                  >
                    Start from Conservative
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      const next = presetWeights("aggressive");
                      setCustomDraft(draftFromWeights(next));
                    }}
                  >
                    Start from Aggressive
                  </button>
                </div>
                {!customCheck.ok ? (
                  <ul className="error-list">
                    {customCheck.errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                ) : customSavedNote ? (
                  <p className="ok-note">Custom targets saved in this browser.</p>
                ) : (
                  <p className="ok-note">Custom targets are valid. Save to keep them after reload.</p>
                )}
                {customDraftDiffers ? (
                  <p className="banner">
                    The table still uses the last valid targets until these custom weights sum to 100%.
                  </p>
                ) : null}
                {bucket === "custom" && !validateCustomWeights(customWeights).ok ? (
                  <p className="banner danger">Saved custom targets are invalid, so Conservative Growth is shown until you save a valid set.</p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>Accounts</h2>
              <p>All accounts are included until you narrow the chips.</p>
            </div>
            <div className="account-filter">
              <button
                type="button"
                className={accountSelection === "all" ? "chip on" : "chip"}
                onClick={() => setAccountSelection("all")}
              >
                All
              </button>
              {accounts.map((account) => {
                const on =
                  accountSelection === "all" || accountSelection.includes(account.hashValue);
                return (
                  <button
                    key={account.hashValue}
                    type="button"
                    className={on && accountSelection !== "all" ? "chip on" : "chip"}
                    onClick={() => toggleAccount(account.hashValue)}
                  >
                    {account.label}
                    {account.nickname ? ` · ${account.nickname}` : ""}
                    {account.type ? ` · ${account.type}` : ""}
                  </button>
                );
              })}
            </div>
            {failedBooks.map((book) => (
              <p key={book.account.hashValue} className="banner danger">
                {book.account.label}: {book.error}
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
              <p>
                Percents use the combined total of mapped holdings, Other / unmapped, and cash. Other and cash have a
                0% target, so leftover cash or a stock that is not in the thirteen categories counts as drift. Tickers
                inside a category are alternatives, not a stack.
              </p>
            </div>
            <div className="summary-grid">
              <div>
                <span className="pref-label">Mapped</span>
                <strong>{formatMoney(report.mappedValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Other / unmapped</span>
                <strong>{formatMoney(report.otherValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Cash</span>
                <strong>{formatMoney(report.cashValue)}</strong>
              </div>
              <div>
                <span className="pref-label">Closeness</span>
                <strong>{formatPct(report.closenessScore)}</strong>
              </div>
            </div>
            <p className="table-hint">On a narrow screen, scroll the table sideways to see drift and rebalance amounts.</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Holdings</th>
                    <th>Current</th>
                    <th>Target</th>
                    <th>Drift</th>
                    <th>To rebalance</th>
                  </tr>
                </thead>
                <tbody>
                  {report.sleeves.map((row) => (
                    <tr key={row.id} className={row.id === "other" || row.id === "cash" ? "aside" : ""}>
                      <td>
                        <strong>{row.name}</strong>
                        {row.tickers.length > 0 ? <div className="tickers">{row.tickers.join(" · ")}</div> : null}
                        {row.id === "other" ? (
                          <div className="tickers">Not in the thirteen report categories. Target is 0%.</div>
                        ) : null}
                        {row.id === "cash" ? (
                          <div className="tickers">Cash is separate from SGOV. Target is 0%.</div>
                        ) : null}
                      </td>
                      <td>
                        {row.holdings.length === 0 ? (
                          "—"
                        ) : (
                          <div className="holding-list">
                            {row.holdings.map((holding) => (
                              <div key={`${holding.accountHash}:${holding.symbol}`}>
                                {holding.symbol} {formatMoney(holding.marketValue)}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {formatPct(row.currentPct)}
                        <div className="tickers">{formatMoney(row.currentValue)}</div>
                      </td>
                      <td>
                        {formatPct(row.targetPct)}
                        <div className="tickers">{formatMoney(row.targetValue)}</div>
                      </td>
                      <td className={row.driftPct > 0.05 ? "over" : row.driftPct < -0.05 ? "under" : ""}>
                        {formatDriftPct(row.driftPct)}
                      </td>
                      <td className={row.rebalanceDollars > 0.5 ? "under" : row.rebalanceDollars < -0.5 ? "over" : ""}>
                        {formatSignedMoney(row.rebalanceDollars, row.id)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="disclaimer">
              Buy and sell amounts are suggestions for how far each sleeve is from the target. This app does not place,
              replace, or cancel orders.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

function readMode(): Mode {
  const saved = readStorage(MODE_STORAGE_KEY);
  if (saved === "live" || saved === "demo") return saved;
  return defaultAppMode();
}

function draftFromWeights(weights: TargetWeights): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const category of CATEGORIES) {
    draft[category.id] = String(weights[category.id] ?? 0);
  }
  return draft;
}

function weightsFromDraft(draft: Record<string, string>): TargetWeights {
  const weights: TargetWeights = {};
  for (const category of CATEGORIES) {
    const raw = (draft[category.id] ?? "").trim();
    weights[category.id] = raw === "" ? Number.NaN : Number(raw);
  }
  return weights;
}
