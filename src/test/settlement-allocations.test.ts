import { describe, expect, it } from "vitest";
import { autoFill, settlementAllocations, settlementItems } from "@/lib/settlement-allocations";
import type { DealSummary, TruckSummary } from "@/lib/db";

const deals = [
  { id: "d2", deal_no: "002", deal_date: "2026-12-02", buyer_id: "X", supplier_id: "Y", status: "delivered", buyer_balance: 60, supplier_balance: 50 },
  { id: "d1", deal_no: "001", deal_date: "2026-12-01", buyer_id: "X", supplier_id: "Z", status: "delivered", buyer_balance: 40, supplier_balance: 30 },
  { id: "cancelled", buyer_id: "X", supplier_id: "Y", status: "cancelled" },
] as DealSummary[];
const trucks = [
  { id: "truck", deal_id: "d2", vehicle_no: "KA01", transporter_id: "T", status: "delivered", payer: "us", freight_amount: 50, freight_paid: 20 },
  { id: "direct", deal_id: "d2", transporter_id: "T", status: "delivered", payer: "buyer", freight_amount: 50 },
  { id: "cancelled", deal_id: "cancelled", transporter_id: "T", status: "delivered", payer: "us", freight_amount: 50 },
] as TruckSummary[];

describe("other-party deal and truck allocations", () => {
  it("shows X's deals and allocates oldest first across their ₹100 receivable", () => {
    const items = settlementItems("X", true, deals, trucks);
    expect(items.map((i) => [i.key, i.due])).toEqual([["d1|", 40], ["d2|", 60]]);
    expect(autoFill(items, 50)).toEqual({ "d1|": "40.00", "d2|": "10.00" });
  });
  it("shows transporter trucks with remaining freight, excluding externally-paid and cancelled deals", () => {
    expect(settlementItems("T", false, deals, trucks)).toEqual([{ key: "d2|truck", label: "002 · KA01 · Freight", due: 30 }]);
  });
  it("links Y's ₹50 payable to its deal while X pays from a different deal", () => {
    const to = settlementAllocations({ "d2|": "50" }, settlementItems("Y", false, deals, trucks), 50);
    const from = settlementAllocations({ "d1|": "40", "d2|": "10" }, settlementItems("X", true, deals, trucks), 50);
    expect(to).toEqual([{ deal_id: "d2", truck_id: null, amount: 50 }]);
    expect(from.map((a) => a.amount)).toEqual([40, 10]);
  });
  it("preserves the truck id so direct freight payment can update that truck", () => {
    expect(settlementAllocations({ "d2|truck": "30" }, settlementItems("T", false, deals, trucks), 30)).toEqual([{ deal_id: "d2", truck_id: "truck", amount: 30 }]);
  });
  it("keeps only the unallocated remainder at the party level", () => {
    expect(settlementAllocations({ "d1|": "20" }, settlementItems("X", true, deals, trucks), 50)).toEqual([
      { deal_id: "d1", truck_id: null, amount: 20 }, { deal_id: null, truck_id: null, amount: 30 },
    ]);
  });
  it("rejects stale selections, excess total, excess freight and negative allocations", () => {
    const items = settlementItems("T", false, deals, trucks);
    expect(() => settlementAllocations({ "d2|truck": "31" }, items, 31)).toThrow("unpaid freight");
    expect(() => settlementAllocations({ "old|": "1" }, items, 1)).toThrow("changed");
    expect(() => settlementAllocations({ "d2|truck": "30" }, items, 20)).toThrow("more than the payment");
    expect(() => settlementAllocations({ "d2|truck": "-1" }, items, 20)).toThrow("positive");
  });
  it("rejects nonfinite amounts and sub-paisa precision", () => {
    expect(() => settlementAllocations({}, [], Infinity)).toThrow("positive amount");
    expect(() => settlementAllocations({}, [], 1.001)).toThrow("two decimals");
    expect(() => settlementAllocations({ "d1|": "0.001" }, settlementItems("X", true, deals, trucks), 1)).toThrow("two decimals");
  });
});