import { describe, expect, it } from "vitest";
import { balanceText, runningBalances } from "@/components/crm/ledger-table";

describe("ledger running balance", () => {
  it("adds debits and subtracts credits from the opening balance", () => {
    const rows = [{ debit: 546250, credit: 0 }, { debit: 0, credit: 301250 }, { debit: null, credit: 245000 }];
    expect(runningBalances(rows, 0)).toEqual([546250, 245000, 0]);
    expect(runningBalances(rows, -1000)).toEqual([545250, 244000, -1000]);
  });
  it("labels what the party owes as Dr and what we owe as Cr", () => {
    expect(balanceText(245000)).toContain("Dr");
    expect(balanceText(-284000)).toContain("Cr");
    expect(balanceText(0)).not.toMatch(/Dr|Cr/);
  });
});
