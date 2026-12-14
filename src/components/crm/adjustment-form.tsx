import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { adjustmentProfitEffect } from "@/lib/calc";
import { q } from "@/lib/db";
import { fmtDate, inr, today } from "@/lib/format";
import { PartySelect } from "./party-select";
import { Empty, Section, StatusBadge } from "./ui-bits";

export type AdjustmentPreset = { partyId?: string; dealId?: string };

export function AdjustmentDialog({ open, onOpenChange, preset }: { open: boolean; onOpenChange: (o: boolean) => void; preset?: AdjustmentPreset }) {
  const qc = useQueryClient();
  const deals = useQuery(q.deals());
  const [party, setParty] = useState<string | null>(null);
  const [deal, setDeal] = useState("none");
  const [treatment, setTreatment] = useState<"debit" | "credit">("debit");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState("");
  const [clientRef, setClientRef] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setParty(preset?.partyId ?? null); setDeal(preset?.dealId ?? "none"); setTreatment("debit"); setAmount(""); setDate(today()); setDescription("");
    setClientRef(crypto.randomUUID());
  }, [open, preset]);

  const live = (deals.data ?? []).filter((d) => d.status !== "cancelled");
  const mine = party ? live.filter((d) => d.supplier_id === party || d.buyer_id === party || d.id === deal) : [];
  const dealOptions = mine.length > 0 ? mine : live;
  const amt = Number(amount) || 0;
  const effect = adjustmentProfitEffect(treatment, amt);

  async function save() {
    if (!party) { toast.error("Choose a party"); return; }
    if (!(amt > 0)) { toast.error("Enter an amount greater than zero"); return; }
    if (!description.trim()) { toast.error("Enter a description"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("create_adjustment", { _adj: {
      party_id: party, deal_id: deal === "none" ? null : deal, treatment, amount: amt, adj_date: date, description: description.trim(), client_ref: clientRef } });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Adjustment of ${inr(amt)} posted`);
    void qc.invalidateQueries();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Other adjustment</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Party</Label><PartySelect value={party} onChange={setParty} /></div>
          <div className="space-y-1"><Label>Deal</Label>
            <Select value={deal} onValueChange={setDeal}>
              <SelectTrigger aria-label="Deal"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Not linked to a deal</SelectItem>
                {dealOptions.map((d) => <SelectItem key={d.id ?? ""} value={d.id ?? ""}>{d.deal_no} · {d.supplier_name} → {d.buyer_name}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1 sm:col-span-2"><Label>Treatment</Label>
            <Select value={treatment} onValueChange={(v) => setTreatment(v === "credit" ? "credit" : "debit")}>
              <SelectTrigger aria-label="Treatment"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="debit">Debit the party – they owe us more, or we owe them less</SelectItem>
                <SelectItem value="credit">Credit the party – we owe them more, or they owe us less</SelectItem>
              </SelectContent>
            </Select></div>
          <div className="space-y-1"><Label htmlFor="adj-amount">Amount (₹)</Label><Input id="adj-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="adj-date">Date</Label><Input id="adj-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="adj-desc">Description</Label>
            <Textarea id="adj-desc" rows={2} placeholder="e.g. Quality discount, rate difference, round-off" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        </div>
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          The other side of this entry goes to the Other Adjustments account, so the books stay balanced.
          {amt > 0 && <> This {effect > 0 ? "adds" : "takes"} {inr(Math.abs(effect))} {effect > 0 ? "to" : "off"} {deal === "none" ? "overall profit" : "the deal's profit"}.</>}
        </p>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button><Button onClick={() => void save()} disabled={busy}>Post adjustment</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AdjustmentsList({ dealId, partyId, locked }: { dealId?: string; partyId?: string; locked?: boolean }) {
  const qc = useQueryClient();
  const filter = { ...(dealId ? { deal_id: dealId } : {}), ...(partyId ? { party_id: partyId } : {}) };
  const list = useQuery(q.adjustments(filter));
  const [open, setOpen] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const rows = list.data ?? [];

  async function cancel() {
    if (!cancelId) return;
    if (!reason.trim()) { toast.error("Enter a reason"); return; }
    const { error } = await supabase.rpc("cancel_adjustment", { _adjustment_id: cancelId, _reason: reason.trim() });
    if (error) { toast.error(error.message); return; }
    toast.success("Adjustment cancelled and reversed");
    setCancelId(null); setReason(""); void qc.invalidateQueries();
  }

  return (
    <Section title="Other adjustments" actions={!locked && <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add adjustment</Button>}>
      {rows.length === 0 ? <Empty>No adjustments recorded.</Empty> : (
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Party</TableHead>{!dealId && <TableHead>Deal</TableHead>}<TableHead>Description</TableHead>
            <TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead>Status</TableHead><TableHead>History</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
          <TableBody>{rows.map((a) => (
            <TableRow key={a.id} className={a.status === "cancelled" ? "text-muted-foreground" : undefined}>
              <TableCell><div className="font-medium whitespace-nowrap">{a.adj_no}</div><div className="text-xs text-muted-foreground">{fmtDate(a.adj_date)}</div></TableCell>
              <TableCell>{a.party_id ? <Link to="/parties/$partyId" params={{ partyId: a.party_id }} className="text-primary">{a.party_name}</Link> : a.party_name}</TableCell>
              {!dealId && <TableCell className="whitespace-nowrap">{a.deal_id ? <Link to="/deals/$dealId" params={{ dealId: a.deal_id }} search={{ tab: "ledger" }} className="text-primary">{a.deal_no}</Link> : "—"}</TableCell>}
              <TableCell>{a.description}</TableCell>
              <TableCell className="text-right tabular-nums">{a.treatment === "debit" ? inr(a.amount) : ""}</TableCell>
              <TableCell className="text-right tabular-nums">{a.treatment === "credit" ? inr(a.amount) : ""}</TableCell>
              <TableCell><StatusBadge s={a.status} /></TableCell>
              <TableCell className="text-xs text-muted-foreground">
                <div>Posted {fmtDate(a.created_at)}{a.created_by_name ? ` by ${a.created_by_name}` : ""}{a.entry_no ? ` · ${a.entry_no}` : ""}</div>
                {a.status === "cancelled" && <div>Cancelled {fmtDate(a.cancelled_at)}{a.cancelled_by_name ? ` by ${a.cancelled_by_name}` : ""}: {a.cancel_reason}</div>}
              </TableCell>
              <TableCell className="no-print text-right">{a.status !== "cancelled" && a.id && <Button size="sm" variant="ghost" className="text-loss" onClick={() => setCancelId(a.id)}>Cancel</Button>}</TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      )}
      <AdjustmentDialog open={open} onOpenChange={setOpen} preset={filter.deal_id || filter.party_id ? { ...(dealId ? { dealId } : {}), ...(partyId ? { partyId } : {}) } : {}} />
      <Dialog open={cancelId !== null} onOpenChange={(o) => { if (!o) setCancelId(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel this adjustment?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">It stays in the records as cancelled and its accounting entry is reversed.</p>
          <Input placeholder="Reason for cancelling" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for cancelling adjustment" />
          <DialogFooter><Button variant="outline" onClick={() => setCancelId(null)}>Keep adjustment</Button><Button variant="destructive" onClick={() => void cancel()}>Cancel adjustment</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
