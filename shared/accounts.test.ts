import { describe, expect, it } from "vitest";
import { ACCOUNT_DOT_MASK, accountProfileFromSchwab, hiddenAccountLabel, labelAccounts } from "./accounts";

describe("account labels", () => {
  it("hides every digit behind a fixed-length mask and keeps the full number for reveal", () => {
    const [labeled] = labelAccounts([{ accountNumber: "12345678", hashValue: "abc123def456" }]);
    expect(labeled?.accountNumber).toBe("12345678");
    expect(labeled?.label).toBe(hiddenAccountLabel());
    expect(labeled?.label).toBe(`Account: ${ACCOUNT_DOT_MASK}`);
    expect(labeled?.label).not.toMatch(/\d/);
    expect(ACCOUNT_DOT_MASK).toHaveLength(8);
  });

  it("uses the same hidden label when last digits collide", () => {
    const labels = labelAccounts([
      { accountNumber: "11114821", hashValue: "aaaaaaaa1111" },
      { accountNumber: "22224821", hashValue: "bbbbbbbb2222" },
    ]);
    expect(labels.map((row) => row.label)).toEqual([hiddenAccountLabel(), hiddenAccountLabel()]);
    expect(labels.map((row) => row.accountNumber)).toEqual(["11114821", "22224821"]);
  });
});

describe("account profile", () => {
  it("reads account type and nickname beside positions", () => {
    const profile = accountProfileFromSchwab({
      securitiesAccount: {
        type: "MARGIN",
        nickname: "Trading",
        positions: [{ longQuantity: 5, shortQuantity: 0, instrument: { symbol: "AAPL" } }],
      },
    });
    expect(profile.type).toBe("MARGIN");
    expect(profile.nickname).toBe("Trading");
  });
});
