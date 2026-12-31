import { useCallback, useEffect, useMemo, useState } from "react";
import { buildAllocationReport, combineAccountBooks } from "../shared/allocation";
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
  ACCOUNTS_STORAGE_KEY,
  BUCKET_STORAGE_KEY,
  CUSTOM_STORAGE_KEY,
  MODE_STORAGE_KEY,
  parseAccountSelection,
  parseBucketId,
  customBucketOrFallback as fallbackBucket,
  readStoredCustomBucket,
} from "../shared/preferences";
import type { AccountHoldings, BucketId, CustomBucket, CustomCategoryDraft, HoldingsSnapshot } from "../shared/types";
import { fetchAuthStatus, fetchHoldings, logoutLive, type AuthStatus } from "./api";
import { demoAccounts, demoBooks } from "./demoData";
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
  const [accountSelection, setAccountSelection] = useState<"all" | string[]>(() =>
    parseAccountSelection(readStorage(ACCOUNTS_STORAGE_KEY)),
  );
  const [customSavedNote, setCustomSavedNote] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<ClassificationOverrides>(() =>
    readOverrides(readStorage("am-i-close-overrides")),
  );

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
                  <div
                    key={account.hashValue}
                    className={on && accountSelection !== "all" ? "chip on" : "chip"}
                  >
                    <AccountNumber accountNumber={account.accountNumber} />
                    <button
                      type="button"
                      className="chip-select"
                      aria-pressed={on && accountSelection !== "all"}
                      onClick={() => toggleAccount(account.hashValue)}
                    >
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
              <p>
                Percents use the combined total of mapped holdings, Other / unmapped, and cash. Other and cash have a
                0% target. Tickers inside a category are alternatives, not a stack. A custom bucket only maps the
                categories it still includes.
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
            <HoldingsTable
              report={report}
              categories={categories}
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

function readMode(): Mode {
  const saved = readStorage(MODE_STORAGE_KEY);
  if (saved === "live" || saved === "demo") return saved;
  return defaultAppMode();
}
