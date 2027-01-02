import type { AccountHoldings, AccountSummary, Holding, OpenOrder } from "../shared/types";

export const demoAccounts: AccountSummary[] = [
  { hashValue: "demo-brokerage", accountNumber: "10004821", label: "Account: ••••••••", type: "MARGIN", nickname: "Brokerage" },
  { hashValue: "demo-ira", accountNumber: "20009094", label: "Account: ••••••••", type: "IRA", nickname: "Retirement" },
];

function lot(
  account: AccountSummary,
  symbol: string,
  marketValue: number,
  quantity: number,
  description: string,
  assetType = "COLLECTIVE_INVESTMENT",
): Holding {
  return {
    symbol,
    description,
    assetType,
    quantity,
    marketValue,
    accountHash: account.hashValue,
    accountLabel: account.label,
  };
}

function demoOrder(
  account: AccountSummary,
  symbol: string,
  quantity: number,
  orderType: string,
  price: number | null,
): OpenOrder {
  return { symbol, quantity, orderType, price, accountHash: account.hashValue };
}

const brokerage = demoAccounts[0]!;
const ira = demoAccounts[1]!;

export const demoBooks: AccountHoldings[] = [
  {
    account: brokerage,
    cash: 5_000,
    openOrders: [
      demoOrder(brokerage, "IWM", 4, "LIMIT", 220),
      demoOrder(brokerage, "SPY", 2, "MARKET", null),
    ] satisfies OpenOrder[],
    error: null,
    holdings: [
      lot(brokerage, "SPY", 17_000, 27, "SPDR S&P 500 ETF"),
      lot(brokerage, "QQQ", 4_000, 8, "Invesco QQQ Trust"),
      lot(brokerage, "HACK", 1_500, 20, "Amplify Cybersecurity ETF"),
      lot(brokerage, "SOXX", 1_000, 4, "iShares Semiconductor ETF"),
      lot(brokerage, "DRAM", 500, 10, "Roundhill Memory ETF"),
      lot(brokerage, "MAGS", 500, 8, "Roundhill Magnificent Seven ETF"),
      lot(brokerage, "XLV", 8_000, 55, "Health Care Select Sector SPDR"),
      lot(brokerage, "XLF", 5_000, 100, "Financial Select Sector SPDR"),
      lot(brokerage, "XLI", 4_000, 28, "Industrial Select Sector SPDR"),
      lot(brokerage, "XLE", 2_000, 22, "Energy Select Sector SPDR"),
      lot(brokerage, "AAAU", 6_000, 180, "Goldman Sachs Physical Gold ETF"),
      lot(brokerage, "SGOV", 22_000, 220, "iShares 0-3 Month Treasury Bond ETF"),
      lot(brokerage, "VXUS", 9_000, 135, "Vanguard Total International Stock ETF"),
      lot(brokerage, "AAPL", 6_000, 26, "Apple Inc", "EQUITY"),
      lot(brokerage, "NVDA", 3_000, 18, "NVIDIA Corp", "EQUITY"),
      lot(brokerage, "CRWD", 1_500, 12, "CrowdStrike Holdings", "EQUITY"),
      lot(brokerage, "MU", 1_000, 9, "Micron Technology", "EQUITY"),
      lot(brokerage, "JPM", 2_000, 8, "JPMorgan Chase", "EQUITY"),
      lot(brokerage, "GME", 1_000, 20, "GameStop Corp", "EQUITY"),
      lot(brokerage, "TSLA", -2_000, -8, "Tesla Inc", "EQUITY"),
      lot(brokerage, "TSLS", 1_500, 30, "Direxion Daily TSLA Bear 1X ETF"),
      lot(brokerage, "SOXL", 1_500, 20, "Direxion Daily Semiconductor Bull 3X ETF"),
    ],
  },
  {
    account: ira,
    cash: 5_000,
    openOrders: [],
    error: null,
    holdings: [
      lot(ira, "VOO", 5_000, 9, "Vanguard S&P 500 ETF"),
      lot(ira, "QQQM", 8_000, 38, "Invesco NASDAQ 100 ETF"),
      lot(ira, "SMH", 6_000, 22, "VanEck Semiconductor ETF"),
      lot(ira, "EWY", 4_000, 50, "iShares MSCI South Korea ETF"),
      lot(ira, "SIX", 3_000, 70, "Global X Magnificent Six ETF"),
      lot(ira, "XLV", 2_000, 14, "Health Care Select Sector SPDR"),
      lot(ira, "XLF", 2_000, 40, "Financial Select Sector SPDR"),
      lot(ira, "AAAU", 2_000, 60, "Goldman Sachs Physical Gold ETF"),
      lot(ira, "SGOV", 2_000, 20, "iShares 0-3 Month Treasury Bond ETF"),
      lot(ira, "VEA", 4_000, 70, "Vanguard FTSE Developed Markets ETF"),
      lot(ira, "TSLA", 7_000, 18, "Tesla Inc", "EQUITY"),
    ],
  },
];
