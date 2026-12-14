import { n, type DealSummary, type TruckSummary } from "./db";

export type SettlementItem = { key: string; label: string; due: number };
export type SettlementAllocation = { deal_id: string | null; truck_id: string | null; amount: number };

/** Relevant deal balances for the paying/receiving side, plus freight trucks we owe. */
export function settlementItems(party: string | null, paying: boolean, deals: DealSummary[], trucks: TruckSummary[]): SettlementItem[] {
  if (!party) return [];
  const live = deals.filter((d) => d.status !== "cancelled").sort((a, b) => (a.deal_date ?? "").localeCompare(b.deal_date ?? "") || (a.deal_no ?? "").localeCompare(b.deal_no ?? ""));
  const items = live.filter((d) => paying ? d.buyer_id === party : d.supplier_id === party).map((d) => ({
    key: `${d.id}|`, label: `${d.deal_no ?? ""} · ${paying ? "Buyer receivable" : "Seller payable"}`, due: n(paying ? d.buyer_balance : d.supplier_balance),
  }));
  if (!paying) {
    items.push(...trucks.filter((t) => t.transporter_id === party && t.status !== "cancelled" && (t.payer ?? "us") === "us" && live.some((d) => d.id === t.deal_id)).map((t) => ({
      key: `${t.deal_id}|${t.id}`, label: `${live.find((d) => d.id === t.deal_id)?.deal_no ?? ""} · ${t.vehicle_no ?? ""} · Freight`, due: Math.max(n(t.freight_amount) - n(t.freight_paid), 0),
    })));
  }
  // Other roles can still link an advance/credit to a deal, rather than losing its context.
  for (const d of live.filter((x) => x.supplier_id === party || x.buyer_id === party)) {
    if (!items.some((x) => x.key === `${d.id}|`)) items.push({ key: `${d.id}|`, label: `${d.deal_no ?? ""} · ${paying ? "Payment on our behalf" : "Received on our behalf"}`, due: 0 });
  }
  return items;
}

export function autoFill(items: SettlementItem[], amount: number): Record<string, string> {
  let left = Math.round(amount * 100);
  const result: Record<string, string> = {};
  for (const item of items) {
    const take = Math.min(left, Math.max(Math.round(item.due * 100), 0));
    if (take > 0) { result[item.key] = (take / 100).toFixed(2); left -= take; }
  }
  return result;
}

/** Reject stale/invalid selections and explicitly keep the remainder unlinked. */
export function settlementAllocations(values: Record<string, string>, items: SettlementItem[], amount: number): SettlementAllocation[] {
  const cents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || cents <= 0 || Math.abs(amount * 100 - cents) > 0.00001) throw new Error("Enter a positive amount with at most two decimals");
  const result: SettlementAllocation[] = [];
  let total = 0;
  for (const [key, value] of Object.entries(values)) {
    if (!value.trim()) continue;
    const v = Number(value); const c = Math.round(v * 100);
    if (!Number.isFinite(v) || v < 0 || Math.abs(v * 100 - c) > 0.00001) throw new Error("Allocation amounts must be positive with at most two decimals");
    if (!c) continue;
    const item = items.find((i) => i.key === key);
    if (!item) throw new Error("A selected deal or truck has changed. Select it again");
    const [deal, truck] = key.split("|");
    if (!deal) throw new Error("Choose a deal for each allocation");
    if (truck && c > Math.round(item.due * 100)) throw new Error("Truck allocation exceeds its unpaid freight");
    result.push({ deal_id: deal, truck_id: truck || null, amount: c / 100 }); total += c;
  }
  if (total > cents) throw new Error("Allocated amount is more than the payment");
  if (total < cents) result.push({ deal_id: null, truck_id: null, amount: (cents - total) / 100 });
  return result;
}