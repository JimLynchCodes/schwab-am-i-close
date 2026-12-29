const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const pct = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatMoney(amount: number): string {
  return usd.format(amount);
}

export function formatPct(amount: number): string {
  return `${pct.format(amount)}%`;
}

export function formatDriftPct(amount: number): string {
  const text = pct.format(Math.abs(amount));
  if (amount > 0) return `+${text}%`;
  if (amount < 0) return `−${text}%`;
  return `${text}%`;
}

export function formatSignedMoney(amount: number, sleeveId?: string): string {
  if (sleeveId === "cash") {
    if (amount < 0) return `Deploy ${usd.format(Math.abs(amount))}`;
    if (amount > 0) return `Raise ${usd.format(amount)}`;
    return "Hold";
  }
  if (amount > 0) return `Buy ${usd.format(amount)}`;
  if (amount < 0) return `Sell ${usd.format(Math.abs(amount))}`;
  return "Hold";
}

export function closenessLabel(score: number): string {
  if (score >= 95) return "Very close";
  if (score >= 85) return "Close";
  if (score >= 70) return "Somewhat close";
  return "Far from target";
}
