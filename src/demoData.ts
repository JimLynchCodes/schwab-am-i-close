import type { AccountHoldings, AccountSummary, Holding } from "../shared/types";

export const demoAccounts: AccountSummary[] = [
  { hashValue: "demo-brokerage", label: "••••4821", type: "MARGIN", nickname: "Brokerage" },
  { hashValue: "demo-ira", label: "••••9094", type: "IRA", nickname: "Retirement" },
];

function lot(
  account: AccountSummary,
  symbol: string,
  marketValue: number,
  quantity: number,
  description: string,
): Holding {
  return {
    symbol,
    description,
    assetType: "COLLECTIVE_INVESTMENT",
    quantity,
    marketValue,
    accountHash: account.hashValue,
    accountLabel: account.label,
  };
}

const brokerage = demoAccounts[0]!;
const ira = demoAccounts[1]!;

export const demoBooks: AccountHoldings[] = [
  {
    account: brokerage,
    cash: 5_000,
    error: null,
    holdings: [
      lot(brokerage, "SPY", 20_000, 32, "SPDR S&P 500 ETF"),
      lot(brokerage, "QQQ", 4_000, 8, "Invesco QQQ Trust"),
      lot(brokerage, "HACK", 3_000, 40, "Amplify Cybersecurity ETF"),
      lot(brokerage, "SOXX", 1_000, 4, "iShares Semiconductor ETF"),
      lot(brokerage, "DRAM", 1_500, 30, "Roundhill Memory ETF"),
      lot(brokerage, "MAGS", 500, 8, "Roundhill Magnificent Seven ETF"),
      lot(brokerage, "XLV", 8_000, 55, "Health Care Select Sector SPDR"),
      lot(brokerage, "XLF", 7_000, 140, "Financial Select Sector SPDR"),
      lot(brokerage, "XLI", 4_000, 28, "Industrial Select Sector SPDR"),
      lot(brokerage, "XLE", 2_000, 22, "Energy Select Sector SPDR"),
      lot(brokerage, "AAAU", 6_000, 180, "Goldman Sachs Physical Gold ETF"),
      lot(brokerage, "SGOV", 22_000, 220, "iShares 0-3 Month Treasury Bond ETF"),
      lot(brokerage, "VXUS", 10_000, 150, "Vanguard Total International Stock ETF"),
      lot(brokerage, "AAPL", 6_000, 26, "Apple Inc"),
    ],
  },
  {
    account: ira,
    cash: 5_000,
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
      lot(ira, "TSLA", 7_000, 18, "Tesla Inc"),
    ],
  },
];
