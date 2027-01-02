import { useMemo, useState } from "react";
import type { AllocationReport, SleeveRow } from "../../shared/allocation";
import { sortRows, nextSort } from "../../shared/sort";
import type { CategoryDef, SortDir, SortKey } from "../../shared/types";
import { inverseTag, isLeveragedEtf, LEVERAGED_WARNING } from "../../shared/gearedEtfs";
import { formatDriftPct, formatMoney, formatPct } from "../format";

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: "name", label: "Name" },
  { key: "netLiq", label: "Current net liq" },
  { key: "targetNetLiq", label: "Target net liq" },
  { key: "amountOverUnder", label: "Amount over/under" },
  { key: "percentOverUnder", label: "Percent over/under" },
];

export function HoldingsTable(props: {
  report: AllocationReport;
  categories: readonly CategoryDef[];
  onOverride: (symbol: string, categoryId: string | null) => void;
  changedKeys?: ReadonlySet<string>;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const sleeves = useMemo(() => {
    const categories = props.report.sleeves.filter((row) => row.id !== "other" && row.id !== "cash");
    const tail = props.report.sleeves.filter((row) => row.id === "other" || row.id === "cash");
    return [...sortRows(categories, sortKey, sortDir), ...tail];
  }, [props.report.sleeves, sortKey, sortDir]);

  function toggle(id: string): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function clickSort(key: SortKey): void {
    const next = nextSort(sortKey, sortDir, key);
    setSortKey(next.key);
    setSortDir(next.dir);
  }

  const totals = {
    netLiq: props.report.totalValue,
    targetNetLiq: props.report.totalValue,
    amountOverUnder: 0,
    percentOverUnder: 0,
  };

  return (
    <div>
      <div className="sort-bar" role="group" aria-label="Sort categories and positions">
        <span className="pref-label">Sort</span>
        {SORTS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={sortKey === item.key ? "chip on" : "chip"}
            onClick={() => clickSort(item.key)}
          >
            {item.label}
            {sortKey === item.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
          </button>
        ))}
      </div>
      <p className="table-hint">On a narrow screen, scroll the table sideways to see every column.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Current net liq</th>
              <th>Target net liq</th>
              <th>Amount over/under</th>
              <th>Percent over/under</th>
            </tr>
          </thead>
          <tbody>
            {sleeves.map((row) => (
              <CategoryBlock
                key={row.id}
                row={row}
                open={expanded.has(row.id)}
                sortKey={sortKey}
                sortDir={sortDir}
                categories={props.categories}
                onToggle={() => toggle(row.id)}
                onOverride={props.onOverride}
                changedKeys={props.changedKeys}
              />
            ))}
            <tr className="totals-row">
              <td>
                <strong>Total</strong>
              </td>
              <td>{formatMoney(totals.netLiq)}</td>
              <td>{formatMoney(totals.targetNetLiq)}</td>
              <td>{formatMoney(totals.amountOverUnder)}</td>
              <td>{formatPct(totals.percentOverUnder)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CategoryBlock(props: {
  row: SleeveRow;
  open: boolean;
  sortKey: SortKey;
  sortDir: SortDir;
  categories: readonly CategoryDef[];
  onToggle: () => void;
  onOverride: (symbol: string, categoryId: string | null) => void;
  changedKeys?: ReadonlySet<string>;
}) {
  const positions = sortRows(props.row.positions, props.sortKey, props.sortDir);
  const canExpand = props.row.id !== "cash";
  return (
    <>
      <tr className={props.row.id === "other" || props.row.id === "cash" ? "aside" : ""}>
        <td>
          {canExpand ? (
            <button type="button" className="expand" aria-expanded={props.open} onClick={props.onToggle}>
              <span aria-hidden="true">{props.open ? "▾" : "▸"}</span> {props.row.name}
            </button>
          ) : (
            <strong>{props.row.name}</strong>
          )}
          {props.row.tickers.length > 0 ? <div className="tickers">{props.row.tickers.join(" · ")}</div> : null}
        </td>
        <td className={props.changedKeys?.has(props.row.id) ? "flash" : ""}>{formatMoney(props.row.netLiq)}</td>
        <td>{formatMoney(props.row.targetNetLiq)}</td>
        <td className={props.row.amountOverUnder > 0.5 ? "over" : props.row.amountOverUnder < -0.5 ? "under" : ""}>
          {formatOverUnderMoney(props.row.amountOverUnder)}
        </td>
        <td className={props.row.percentOverUnder > 0.05 ? "over" : props.row.percentOverUnder < -0.05 ? "under" : ""}>
          {formatDriftPct(props.row.percentOverUnder)}
        </td>
      </tr>
      {props.open
        ? positions.map((position) => (
            <tr key={`${props.row.id}:${position.holding.symbol}`} className="position-row">
              <td>
                <div className="position-name">
                  <strong>{position.holding.symbol}</strong>
                  {position.overridden ? <span className="override-tag">Overridden</span> : null}
                  {isLeveragedEtf(position.holding) ? (
                    <span className="leverage-badge" title={LEVERAGED_WARNING}>
                      Leveraged
                    </span>
                  ) : null}
                </div>
                {inverseTag(position.holding) ? <div className="tickers">{inverseTag(position.holding)}</div> : null}
                <div className="tickers">
                  {position.holding.description ?? position.holding.assetType ?? ""} · share of category{" "}
                  {formatPct(position.shareOfCategoryPct)} · share of book {formatPct(position.shareOfPortfolioPct)}
                </div>
                {props.row.id === "shorts" ? (
                  <div className="tickers">Shorts stay in this category. A reclassification applies only if the position becomes long.</div>
                ) : (
                <div className="reclass">
                  <label>
                    Reclassify
                    <select
                      value={position.overridden ? props.row.id : ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        props.onOverride(position.holding.symbol, value === "" ? null : value);
                      }}
                    >
                      <option value="">Automatic</option>
                      {props.categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                      <option value="other">Other / unmapped</option>
                    </select>
                  </label>
                  {position.overridden ? (
                    <button type="button" className="text-button" onClick={() => props.onOverride(position.holding.symbol, null)}>
                      Reset
                    </button>
                  ) : null}
                </div>
                )}
              </td>
              <td className={props.changedKeys?.has(position.holding.symbol) ? "flash" : ""}>{formatMoney(position.netLiq)}</td>
              <td>{formatMoney(position.targetNetLiq)}</td>
              <td className={position.amountOverUnder > 0.5 ? "over" : position.amountOverUnder < -0.5 ? "under" : ""}>
                {formatOverUnderMoney(position.amountOverUnder)}
              </td>
              <td
                className={position.percentOverUnder > 0.05 ? "over" : position.percentOverUnder < -0.05 ? "under" : ""}
              >
                {formatDriftPct(position.percentOverUnder)}
              </td>
            </tr>
          ))
        : null}
    </>
  );
}

function formatOverUnderMoney(amount: number): string {
  if (amount > 0) return `+${formatMoney(amount)}`;
  if (amount < 0) return `−${formatMoney(Math.abs(amount))}`;
  return formatMoney(0);
}
