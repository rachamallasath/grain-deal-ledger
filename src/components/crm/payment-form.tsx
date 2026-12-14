import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { q, n, type DealSummary, type TruckSummary, type PaymentType, type PartyRole } from "@/lib/db";
import { inr, today } from "@/lib/format";
import { PartySelect } from "./party-select";
import { settlementItems, settlementAllocations } from "@/lib/settlement-allocations";
import { SettlementAllocationPanel } from "./settlement-allocation-panel";
import { DealSummaryToggle } from "./deal-summary-toggle";

const TYPES: { v: PaymentType; label: string; role?: PartyRole }[] = [
  { v: "supplier_payment", label: "Payment to Supplier", role: "supplier" },
  { v: "buyer_receipt", label: "Receipt from Buyer", role: "buyer" },
  { v: "transporter_payment", label: "Payment to Transporter", role: "transporter" },
  { v: "other_payment", label: "Other Payment" },
  { v: "other_receipt", label: "Other Receipt" },
];

/** Deals (or trucks, for transporters) of this party that a payment can be linked to. Key is `dealId|truckId`. */
export function openItemsFor(type: PaymentType | null, party: string | null, deals: DealSummary[], trucks: TruckSummary[]): { key: string; label: string; due: number }[] {
  if (!party) return [];
  const ds = deals.filter((d) => d.status !== "cancelled").sort((a, b) => (a.deal_date ?? "").localeCompare(b.deal_date ?? "") || (a.deal_no ?? "").localeCompare(b.deal_no ?? ""));
  if (type === "supplier_payment") return ds.filter((d) => d.supplier_id === party).map((d) => ({ key: `${d.id}|`, label: d.deal_no ?? "", due: n(d.supplier_balance) }));
  if (type === "buyer_receipt") return ds.filter((d) => d.buyer_id === party).map((d) => ({ key: `${d.id}|`, label: d.deal_no ?? "", due: n(d.buyer_balance) }));
  if (type === "transporter_payment") return trucks.filter((x) => x.transporter_id === party && x.status !== "cancelled" && (x.payer ?? "us") === "us" && ds.some((d) => d.id === x.deal_id)).map((x) => ({
    key: `${x.deal_id}|${x.id}`, label: `${ds.find((d) => d.id === x.deal_id)?.deal_no ?? ""} · ${x.vehicle_no}`, due: Math.max(n(x.freight_amount) - n(x.freight_paid), 0) }));
  return ds.filter((d) => d.supplier_id === party || d.buyer_id === party).map((d) => ({ key: `${d.id}|`, label: d.deal_no ?? "", due: 0 }));
}

const INCOMING: PaymentType[] = ["buyer_receipt", "other_receipt"];

/** Who paid and who received when a payment is settled through another party instead of our cash or bank. */
export function viaPartyDirection(type: PaymentType, party: string, otherParty: string, partyDeal: string | null, otherDeal: string | null) {
  return INCOMING.includes(type)
    ? { from_party_id: party, to_party_id: otherParty, from_deal_id: partyDeal, to_deal_id: otherDeal }
    : { from_party_id: otherParty, to_party_id: party, from_deal_id: otherDeal, to_deal_id: partyDeal };
}

export type PaymentPreset = { type?: PaymentType; partyId?: string; dealId?: string; truckId?: string; amount?: number };

export function PaymentDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: PaymentPreset }) {
  const qc = useQueryClient();
  const accounts = useQuery(q.accounts());
  const deals = useQuery(q.deals());
  const trucks = useQuery(q.allTrucks());
  const [type, setType] = useState<PaymentType>("supplier_payment");
  const [party, setParty] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<"cash" | "bank_transfer" | "upi" | "cheque" | "other" | "party">("cash");
  const [other, setOther] = useState<string | null>(null);
  const [otherAlloc, setOtherAlloc] = useState<Record<string, string>>({});
  const [account, setAccount] = useState<string>("");
  const [upi, setUpi] = useState(""); const [bankRef, setBankRef] = useState(""); const [remarks, setRemarks] = useState("");
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [clientRef, setClientRef] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(preset?.type ?? "supplier_payment"); setParty(preset?.partyId ?? null);
    setAmount(preset?.amount ? String(preset.amount) : ""); setDate(today()); setMode("cash"); setUpi(""); setBankRef(""); setRemarks("");
    setAlloc(preset?.dealId && preset.amount ? { [`${preset.dealId}|${preset.truckId ?? ""}`]: String(preset.amount) } : {});
    setOther(null); setOtherAlloc({});
    setClientRef(crypto.randomUUID());
  }, [open, preset]);
  const moneyAccounts = (accounts.data ?? []).filter((a) => ["cash", "bank", "financial"].includes(a.kind) && a.active);
  useEffect(() => {
    if (mode === "party") return;
    const want = mode === "cash" ? moneyAccounts.find((a) => a.kind === "cash") : moneyAccounts.find((a) => a.kind === "bank") ?? moneyAccounts[0];
    if (want) setAccount(want.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accounts.data]);

  const t = TYPES.find((x) => x.v === type);
  const openItems = useMemo(() => openItemsFor(type, party, deals.data ?? [], trucks.data ?? []), [party, type, deals.data, trucks.data]);
  const allocTotal = Object.values(alloc).reduce((a, v) => a + (Number(v) || 0), 0);
  const amt = Number(amount) || 0;

  const incoming = INCOMING.includes(type);
  const viaParty = mode === "party";
  const otherItems = settlementItems(other, !incoming, deals.data ?? [], trucks.data ?? []);
  const loadingItems = deals.isPending || trucks.isPending;

  async function saveViaParty() {
    if (!party) { toast.error("Choose a party"); return; }
    if (!other) { toast.error(incoming ? "Choose the party who received the money" : "Choose the party who paid"); return; }
    if (other === party) { toast.error("The other party must be a different party"); return; }
    if (!(amt > 0)) { toast.error("Enter an amount greater than zero"); return; }
    if (loadingItems || deals.isError || trucks.isError) { toast.error("Deals and trucks must load before saving"); return; }
    let partyAllocations; let otherAllocations;
    try {
      partyAllocations = settlementAllocations(alloc, openItems, amt);
      otherAllocations = settlementAllocations(otherAlloc, otherItems, amt);
      if (type === "transporter_payment" && partyAllocations.some((a) => !a.truck_id)) throw new Error("Allocate the full transporter payment to trucks");
      if (otherItems.length > 0 && otherItems.every((i) => Boolean(i.key.split("|")[1])) && otherAllocations.some((a) => !a.truck_id)) throw new Error("Allocate the full amount to the other party's trucks");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Check the allocations"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("create_settlement_batch", { _s: {
      ...viaPartyDirection(type, party, other, null, null),
      amount: amt, settlement_date: date, reference: bankRef.trim(), description: remarks.trim(), client_ref: clientRef },
      _from_allocations: incoming ? partyAllocations : otherAllocations,
      _to_allocations: incoming ? otherAllocations : partyAllocations });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${inr(amt)} settled through another party, no cash or bank used`);
    void qc.invalidateQueries();
    onOpenChange(false);
  }

  function autoAllocate() {
    let left = amt; const next: Record<string, string> = {};
    for (const it of openItems) { if (left <= 0) break; const take = Math.min(left, it.due); if (take > 0) { next[it.key] = take.toFixed(2); left -= take; } }
    setAlloc(next);
  }

  async function save() {
    if (viaParty) { await saveViaParty(); return; }
    if (!party) { toast.error("Choose a party"); return; }
    if (!(amt > 0)) { toast.error("Enter an amount greater than zero"); return; }
    if (!account) { toast.error("Choose a cash or bank account"); return; }
    if (allocTotal > amt + 0.001) { toast.error("Allocated amount is more than the payment"); return; }
    setBusy(true);
    const allocations = Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([k, v]) => {
      const [deal_id, truck_id] = k.split("|"); return { deal_id, truck_id: truck_id || null, amount: Number(v) };
    });
    const { error } = await supabase.rpc("create_payment", {
      _payment: { payment_type: type, party_id: party, amount: amt, payment_date: date, mode, account_id: account, upi_ref: upi || null, bank_ref: bankRef || null, remarks: remarks || null, client_ref: clientRef },
      _allocations: allocations,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${t?.label ?? "Payment"} of ${inr(amt)} saved`);
    for (const k of ["payments", "deals", "deal", "parties", "party-ledger", "deal-ledger", "account-balances", "account-txns", "trucks"]) void qc.invalidateQueries({ queryKey: [k] });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Record payment / receipt</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Type</Label>
            <Select value={type} onValueChange={(v) => { setType(v as PaymentType); setParty(null); setOther(null); setAlloc({}); setOtherAlloc({}); }}>
              <SelectTrigger aria-label="Payment type"><SelectValue /></SelectTrigger>
              <SelectContent>{TYPES.map((x) => <SelectItem key={x.v} value={x.v}>{x.label}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><Label>Party</Label><PartySelect value={party} onChange={(v) => { setParty(v); setAlloc({}); }} {...(t?.role ? { role: t.role } : {})} /></div>
          <div className="space-y-1"><Label htmlFor="pay-amount">Amount (₹)</Label><Input id="pay-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1"><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1"><Label>Mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
              <SelectTrigger aria-label="Payment mode"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="cash">Cash</SelectItem><SelectItem value="bank_transfer">Bank transfer</SelectItem><SelectItem value="upi">UPI</SelectItem><SelectItem value="cheque">Cheque</SelectItem>
                <SelectItem value="party">Other party (paid directly)</SelectItem><SelectItem value="other">Other</SelectItem></SelectContent>
            </Select></div>
          {!viaParty && <div className="space-y-1"><Label>Cash / bank account</Label>
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{moneyAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select></div>}
          {viaParty && <>
            <div className="space-y-1"><Label htmlFor="pay-other">{incoming ? "Paid directly to" : "Paid by (other party)"}</Label>
              <PartySelect id="pay-other" value={other} onChange={(v) => { setOther(v); setOtherAlloc({}); }} placeholder={incoming ? "Who received the money" : "Who paid on our behalf"} /></div>
            <div className="space-y-1"><Label>Reference (optional)</Label><Input value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="UTR, cheque or bank reference" /></div>
            <p className="text-xs text-muted-foreground sm:col-span-2">{incoming
              ? "No cash or bank is used. This party owes us less, and what we owe the other party goes down by the same amount (or they owe us more)."
              : "No cash or bank is used. We owe this party less, and what the other party owes us goes down by the same amount (or we owe them more)."}
              {type === "transporter_payment" ? " Allocate to trucks below so their paid and due amounts update too." : ""}</p>
          </>}
          {mode === "upi" && <div className="space-y-1"><Label>UPI reference</Label><Input value={upi} onChange={(e) => setUpi(e.target.value)} /></div>}
          {(mode === "bank_transfer" || mode === "cheque") && <div className="space-y-1"><Label>Bank / cheque reference</Label><Input value={bankRef} onChange={(e) => setBankRef(e.target.value)} /></div>}
          <div className="space-y-1 sm:col-span-2"><Label>Remarks</Label><Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
        </div>
        {viaParty && <>
          {party && <SettlementAllocationPanel title="This party's deals / trucks" items={openItems} values={alloc} onChange={setAlloc} amount={amt} loading={loadingItems} deals={deals.data ?? []} partyId={party} />}
          {other && <SettlementAllocationPanel title="Other party's deals / trucks" items={otherItems} values={otherAlloc} onChange={setOtherAlloc} amount={amt} loading={loadingItems} deals={deals.data ?? []} partyId={other} />}
        </>}
        {party && !viaParty && (
          <div className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium">Link to deals <span className="font-normal text-muted-foreground">(optional – leave blank to keep as advance)</span></p>
              <Button type="button" size="sm" variant="outline" onClick={autoAllocate} disabled={!amt}>Auto-fill oldest first</Button>
            </div>
            {openItems.length === 0 ? <p className="text-xs text-muted-foreground">No open deals for this party.</p> : (
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {openItems.map((it) => (
                  <div key={it.key} className="grid grid-cols-[minmax(0,1fr)_auto_7rem] items-center gap-2 text-sm">
                    <DealSummaryToggle label={it.label} deal={(deals.data ?? []).find((d) => d.id === it.key.split("|")[0])} partyId={party} /><span className="text-xs text-muted-foreground">due {inr(it.due)}</span>
                    <Input className="h-8" type="number" min={0} step="0.01" value={alloc[it.key] ?? ""} onChange={(e) => setAlloc((p) => ({ ...p, [it.key]: e.target.value }))} />
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Allocated {inr(allocTotal)} · Unallocated advance {inr(Math.max(amt - allocTotal, 0))}</p>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
