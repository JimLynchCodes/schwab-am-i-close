import type { SortDir, SortKey } from "./types";

export interface SortableRow {
  name: string;
  netLiq: number;
  targetNetLiq: number;
  amountOverUnder: number;
  percentOverUnder: number;
}

export function sortRows<T extends SortableRow>(rows: readonly T[], key: SortKey, dir: SortDir): T[] {
  const signed = dir === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const cmp = compare(left, right, key);
    if (cmp !== 0) return cmp * signed;
    return left.name.localeCompare(right.name);
  });
}

function compare(left: SortableRow, right: SortableRow, key: SortKey): number {
  if (key === "name") return left.name.localeCompare(right.name);
  return left[key] - right[key];
}

export function nextSort(currentKey: SortKey, currentDir: SortDir, clicked: SortKey): { key: SortKey; dir: SortDir } {
  if (currentKey !== clicked) return { key: clicked, dir: clicked === "name" ? "asc" : "desc" };
  return { key: clicked, dir: currentDir === "asc" ? "desc" : "asc" };
}
