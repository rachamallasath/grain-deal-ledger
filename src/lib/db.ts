import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Pub = Database["public"];
export type DealSummary = Pub["Views"]["deal_summary"]["Row"];
export type TruckSummary = Pub["Views"]["truck_summary"]["Row"];
export type PartyBalance = Pub["Views"]["party_balances"]["Row"];
export type PaymentSummary = Pub["Views"]["payment_summary"]["Row"];
export type AdjustmentSummary = Pub["Views"]["adjustment_summary"]["Row"];
export type SettlementSummary = Pub["Views"]["settlement_summary"]["Row"];
export type CrossDue = Pub["Views"]["deal_cross_dues"]["Row"];
export type Party = Pub["Tables"]["parties"]["Row"];
export type Account = Pub["Tables"]["accounts"]["Row"];
export type PartyRole = Pub["Enums"]["party_role"];
export type DealStatus = Pub["Enums"]["deal_status"];
export type PaymentType = Pub["Enums"]["payment_type"];

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

function maybe<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export const q = {
  deals: () => queryOptions({ queryKey: ["deals"], queryFn: async () =>
    must(await supabase.from("deal_summary").select("*").order("deal_date", { ascending: false }).order("deal_no", { ascending: false })) }),
  deal: (id: string) => queryOptions({ queryKey: ["deal", id], queryFn: async () =>
    maybe(await supabase.from("deal_summary").select("*").eq("id", id).maybeSingle()) }),
  trucks: (dealId: string) => queryOptions({ queryKey: ["trucks", dealId], queryFn: async () =>
    must(await supabase.from("truck_summary").select("*").eq("deal_id", dealId).order("created_at")) }),
  allTrucks: () => queryOptions({ queryKey: ["trucks", "all"], queryFn: async () =>
    must(await supabase.from("truck_summary").select("*").order("created_at")) }),
  expenses: (dealId: string) => queryOptions({ queryKey: ["expenses", dealId], queryFn: async () =>
    must(await supabase.from("expense_report").select("*").eq("deal_id", dealId).order("expense_date")) }),
  allExpenses: () => queryOptions({ queryKey: ["expenses", "all"], queryFn: async () =>
    must(await supabase.from("expense_report").select("*").order("expense_date", { ascending: false })) }),
  dealLedger: (dealId: string) => queryOptions({ queryKey: ["deal-ledger", dealId], queryFn: async () =>
    must(await supabase.from("deal_ledger").select("*").eq("deal_id", dealId).order("entry_date").order("created_at")) }),
  parties: () => queryOptions({ queryKey: ["parties"], queryFn: async () =>
    must(await supabase.from("party_balances").select("*").order("name")) }),
  party: (id: string) => queryOptions({ queryKey: ["party", id], queryFn: async () =>
    maybe(await supabase.from("parties").select("*, party_roles(role)").eq("id", id).maybeSingle()) }),
  partyLedger: (id: string) => queryOptions({ queryKey: ["party-ledger", id], queryFn: async () =>
    must(await supabase.from("party_ledger").select("*").eq("party_id", id).order("entry_date").order("created_at")) }),
  payments: () => queryOptions({ queryKey: ["payments"], queryFn: async () =>
    must(await supabase.from("payment_summary").select("*").order("payment_date", { ascending: false }).order("created_at", { ascending: false })) }),
  allocations: (paymentId: string) => queryOptions({ queryKey: ["allocations", paymentId], queryFn: async () =>
    must(await supabase.from("payment_allocations").select("*, deals(deal_no)").eq("payment_id", paymentId)) }),
  accounts: () => queryOptions({ queryKey: ["accounts"], queryFn: async () =>
    must(await supabase.from("accounts").select("*").order("name")) }),
  accountBalances: () => queryOptions({ queryKey: ["account-balances"], queryFn: async () =>
    must(await supabase.from("account_balances").select("*").order("name")) }),
  accountTxns: () => queryOptions({ queryKey: ["account-txns"], queryFn: async () =>
    must(await supabase.from("account_transactions").select("*").order("txn_date")) }),
  commodities: () => queryOptions({ queryKey: ["commodities"], queryFn: async () =>
    must(await supabase.from("commodities").select("*").order("name")) }),
  commodityParams: () => queryOptions({ queryKey: ["commodity-params"], queryFn: async () =>
    must(await supabase.from("commodity_parameters").select("*").order("name")) }),
  dealParams: (dealId: string) => queryOptions({ queryKey: ["deal-params", dealId], queryFn: async () =>
    must(await supabase.from("deal_parameters").select("*").eq("deal_id", dealId)) }),
  categories: () => queryOptions({ queryKey: ["categories"], queryFn: async () =>
    must(await supabase.from("expense_categories").select("*").order("name")) }),
  documents: (filter: { deal_id?: string; party_id?: string; payment_id?: string; expense_id?: string }) => queryOptions({
    queryKey: ["documents", filter], queryFn: async () => {
      let qb = supabase.from("documents").select("*").order("created_at", { ascending: false });
      if (filter.deal_id) qb = qb.eq("deal_id", filter.deal_id);
      if (filter.party_id) qb = qb.eq("party_id", filter.party_id);
      if (filter.payment_id) qb = qb.eq("payment_id", filter.payment_id);
      if (filter.expense_id) qb = qb.eq("expense_id", filter.expense_id);
      return must(await qb);
    } }),
  adjustments: (filter: { deal_id?: string; party_id?: string }) => queryOptions({
    queryKey: ["adjustments", filter], queryFn: async () => {
      let qb = supabase.from("adjustment_summary").select("*").order("adj_date", { ascending: false }).order("created_at", { ascending: false });
      if (filter.deal_id) qb = qb.eq("deal_id", filter.deal_id);
      if (filter.party_id) qb = qb.eq("party_id", filter.party_id);
      return must(await qb);
    } }),
  settlements: (filter: { deal_id?: string; party_id?: string }) => queryOptions({
    queryKey: ["settlements", filter], queryFn: async () => {
      let qb = supabase.from("settlement_summary").select("*").order("settlement_date", { ascending: false }).order("created_at", { ascending: false });
      if (filter.deal_id) qb = qb.or(`from_deal_id.eq.${filter.deal_id},to_deal_id.eq.${filter.deal_id}`);
      if (filter.party_id) qb = qb.or(`from_party_id.eq.${filter.party_id},to_party_id.eq.${filter.party_id}`);
      return must(await qb);
    } }),
  crossDues: (dealId: string) => queryOptions({ queryKey: ["cross-dues", dealId], queryFn: async () =>
    must(await supabase.from("deal_cross_dues").select("*").eq("deal_id", dealId)) }),
  tallyMap: () => queryOptions({ queryKey: ["tally-map"], queryFn: async () => must(await supabase.from("tally_ledger_map").select("*")) }),
  tallyQueue: () => queryOptions({ queryKey: ["tally-queue"], queryFn: async () =>
    must(await supabase.from("tally_voucher_queue").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false })) }),
  tallyRuns: () => queryOptions({ queryKey: ["tally-runs"], queryFn: async () =>
    must(await supabase.from("tally_sync_runs").select("*").order("started_at", { ascending: false }).limit(50)) }),
  users: () => queryOptions({ queryKey: ["users"], queryFn: async () => {
    const profiles = must(await supabase.from("user_profiles").select("*").order("created_at"));
    const roles = must(await supabase.from("user_roles").select("*"));
    return profiles.map((p) => ({ ...p, roles: roles.filter((r) => r.user_id === p.id).map((r) => r.role) }));
  } }),
};

export function n(v: number | string | null | undefined): number {
  return Number(v ?? 0);
}

/** Party outstanding: balance > 0 means party owes us (receivable); < 0 we owe them (payable). */
export function outstandingLabel(balance: number): { text: string; tone: "good" | "bad" | "neutral" } {
  if (Math.abs(balance) < 0.005) return { text: "Settled", tone: "neutral" };
  return balance > 0 ? { text: "Receivable", tone: "good" } : { text: "Payable", tone: "bad" };
}
