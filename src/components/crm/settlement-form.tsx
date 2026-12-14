import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { q } from "@/lib/db";
import { settlementItems, type SettlementItem } from "@/lib/settlement-allocations";
import { fmtDate, inr, today } from "@/lib/format";
import { PartySelect } from "./party-select";
import { Empty, Section, StatusBadge } from "./ui-bits";

export type SettlementPreset = { fromPartyId?: string; toPartyId?: string; fromDealId?: string; toDealId?: string };

/** One party pays another on our behalf: no cash through us, both balances with us move. */
export function SettlementDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: SettlementPreset }) {
  const qc = useQueryClient();
  const deals = useQuery(q.deals());
  const trucks = useQuery(q.allTrucks());
  const parties = useQuery(q.parties());
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [fromDeal, setFromDeal] = useState("none");
  const [toDeal, setToDeal] = useState("none");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [clientRef, setClientRef] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFrom(preset?.fromPartyId ?? null); setTo(preset?.toPartyId ?? null);
    setFromDeal(preset?.fromDealId ? `${preset.fromDealId}|` : "none"); setToDeal(preset?.toDealId ? `${preset.toDealId}|` : "none");
    setAmount(""); setDate(today()); setReference(""); setDescription(""); setClientRef(crypto.randomUUID());
  }, [open, preset]);

  const itemsOf = (party: string | null, paying: boolean) => settlementItems(party, paying, deals.data ?? [], trucks.data ?? []);
  const name = (id: string | null) => (parties.data ?? []).find((p) => p.id === id)?.name ?? "";
  const amt = Number(amount) || 0;
  const pickFrom = (id: string | null) => { setFrom(id); setFromDeal("none"); };
  const pickTo = (id: string | null) => { setTo(id); setToDeal("none"); };

  async function save() {
    if (!from) { toast.error("Choose who paid"); return; }
    if (!to) { toast.error("Choose who received the money"); return; }
    if (from === to) { toast.error("Payer and receiver must be different parties"); return; }
    if (!(amt > 0)) { toast.error("Enter an amount greater than zero"); return; }
    if (deals.isPending || trucks.isPending || deals.isError || trucks.isError) { toast.error("Deals and trucks must load before saving"); return; }
    if ((fromDeal !== "none" && !itemsOf(from, true).some((i) => i.key === fromDeal)) || (toDeal !== "none" && !itemsOf(to, false).some((i) => i.key === toDeal))) { toast.error("Choose a current deal or truck"); return; }
    const [fd, ft] = fromDeal === "none" ? [] : fromDeal.split("|");
    const [td, tt] = toDeal === "none" ? [] : toDeal.split("|");
    setBusy(true);
    const { error } = await supabase.rpc("create_settlement", { _s: {
      from_party_id: from, to_party_id: to, from_deal_id: fd || null, to_deal_id: td || null, from_truck_id: ft || null, to_truck_id: tt || null,
      amount: amt, settlement_date: date, reference: reference.trim(), description: description.trim(), client_ref: clientRef } });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Direct settlement of ${inr(amt)} recorded`);
    void qc.invalidateQueries();
    onOpenChange(false);
  }

  const dealSelect = (label: string, value: string, set: (v: string) => void, items: SettlementItem[]) => (
    <div className="space-y-1"><Label>{label}</Label>
      <Select value={value} onValueChange={set}>
        <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="none">Not linked to a deal</SelectItem>
          {items.map((i) => <SelectItem key={i.key} value={i.key}>{i.label} · due {inr(i.due)}</SelectItem>)}</SelectContent>
      </Select></div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Direct settlement between parties</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Paid by</Label><PartySelect value={from} onChange={pickFrom} placeholder="Who paid" /></div>
          <div className="space-y-1"><Label>Received by</Label><PartySelect value={to} onChange={pickTo} placeholder="Who got the money" /></div>
          {dealSelect("Payer's deal / truck", fromDeal, setFromDeal, itemsOf(from, true))}
          {dealSelect("Receiver's deal / truck", toDeal, setToDeal, itemsOf(to, false))}
          <div className="space-y-1"><Label htmlFor="st-amount">Amount (₹)</Label><Input id="st-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="st-date">Date</Label><Input id="st-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="st-ref">Reference (optional)</Label><Input id="st-ref" placeholder="UTR, cheque or bank reference" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="st-desc">Note (optional)</Label>
            <Textarea id="st-desc" rows={2} placeholder="e.g. Buyer paid the seller directly against this deal" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        </div>
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          No cash moves through us, so no cash or bank account changes.
          {from && to && amt > 0 && <> {name(from)}'s balance with us is credited {inr(amt)} (they owe us less), and {name(to)}'s balance is debited {inr(amt)} (we owe them less). Both ledgers will show this as a direct settlement.</>}
        </p>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button><Button onClick={() => void save()} disabled={busy}>Record settlement</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SettlementsList({ dealId, partyId, locked, preset }: { dealId?: string; partyId?: string; locked?: boolean; preset?: SettlementPreset }) {
  const qc = useQueryClient();
  const list = useQuery(q.settlements({ ...(dealId ? { deal_id: dealId } : {}), ...(partyId ? { party_id: partyId } : {}) }));
  const [open, setOpen] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const rows = list.data ?? [];

  async function cancel() {
    if (!cancelId) return;
    if (!reason.trim()) { toast.error("Enter a reason"); return; }
    const { error } = await supabase.rpc("cancel_settlement", { _id: cancelId, _reason: reason.trim() });
    if (error) { toast.error(error.message); return; }
    toast.success("Settlement cancelled and reversed");
    setCancelId(null); setReason(""); void qc.invalidateQueries();
  }
  const party = (id: string | null, label: string | null) => id ? <Link to="/parties/$partyId" params={{ partyId: id }} className="text-primary">{label}</Link> : label;
  const deal = (id: string | null, no: string | null) => id ? <Link to="/deals/$dealId" params={{ dealId: id }} search={{ tab: "ledger" }} className="block text-xs text-muted-foreground">{no}</Link> : null;

  return (
    <Section title="Direct settlements between parties" actions={!locked && <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Direct settlement</Button>}>
      {rows.length === 0 ? <Empty>No direct settlements recorded. Use this when one party pays another for us, such as a buyer paying a seller directly.</Empty> : (
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Paid by</TableHead><TableHead /><TableHead>Received by</TableHead><TableHead>Note</TableHead>
            <TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
          <TableBody>{rows.map((s) => (
            <TableRow key={s.id} className={s.status === "cancelled" ? "text-muted-foreground" : undefined}>
              <TableCell><div className="font-medium whitespace-nowrap">{s.settlement_no}</div><div className="text-xs text-muted-foreground">{fmtDate(s.settlement_date)}</div></TableCell>
              <TableCell>{party(s.from_party_id, s.from_party_name)}{deal(s.from_deal_id, s.from_deal_no)}{s.from_vehicle_no && <div className="text-xs">Truck {s.from_vehicle_no}</div>}</TableCell>
              <TableCell><ArrowRight className="h-4 w-4 text-muted-foreground" /></TableCell>
              <TableCell>{party(s.to_party_id, s.to_party_name)}{deal(s.to_deal_id, s.to_deal_no)}{s.to_vehicle_no && <div className="text-xs">Truck {s.to_vehicle_no}</div>}</TableCell>
              <TableCell className="text-sm">{s.description}{s.reference ? <span className="text-xs text-muted-foreground"> · {s.reference}</span> : null}
                {s.status === "cancelled" && <div className="text-xs">Cancelled {fmtDate(s.cancelled_at)}: {s.cancel_reason}</div>}</TableCell>
              <TableCell className={`text-right tabular-nums ${s.status === "cancelled" ? "line-through" : ""}`}>{inr(s.amount)}</TableCell>
              <TableCell><StatusBadge s={s.status} /></TableCell>
              <TableCell className="no-print text-right">{s.status !== "cancelled" && s.id && <Button size="sm" variant="ghost" className="text-loss" onClick={() => setCancelId(s.id)}>{s.batch_ref ? "Cancel allocation" : "Cancel"}</Button>}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      )}
      <SettlementDialog open={open} onOpenChange={setOpen} {...(preset ? { preset } : {})} />
      <Dialog open={cancelId !== null} onOpenChange={(o) => { if (!o) setCancelId(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel this settlement?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">It stays in the records as cancelled and its accounting entry is reversed, so both parties' balances go back.</p>
          {rows.find((s) => s.id === cancelId)?.batch_ref && <p className="text-sm text-muted-foreground">This cancels only this allocation of the split payment. Its other allocations stay recorded.</p>}
          <Input placeholder="Reason for cancelling" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for cancelling settlement" />
          <DialogFooter><Button variant="outline" onClick={() => setCancelId(null)}>Keep settlement</Button><Button variant="destructive" onClick={() => void cancel()}>Cancel settlement</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
