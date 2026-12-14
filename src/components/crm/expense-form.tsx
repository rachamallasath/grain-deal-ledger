import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { q } from "@/lib/db";
import { gstSplit } from "@/lib/calc";
import { inr, today } from "@/lib/format";
import { PartySelect } from "./party-select";

type Exp = Database["public"]["Tables"]["deal_expenses"]["Insert"];
type Side = Database["public"]["Enums"]["expense_side"];

export function ExpenseDialog({ open, onOpenChange, dealId, side, expense, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; dealId: string; side: Side; expense?: Exp | null; onSaved: () => void;
}) {
  const cats = useQuery(q.categories());
  const [f, setF] = useState<Exp>({ deal_id: dealId, category_id: "", amount: 0 });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(expense ? { ...expense } : { deal_id: dealId, side, category_id: "", amount: 0, expense_date: today(), paid_by: "us" }); }, [open, expense, dealId, side]);
  const set = <K extends keyof Exp>(k: K, v: Exp[K]) => setF((p) => ({ ...p, [k]: v }));
  const g = gstSplit(Number(f.amount) || 0, !!f.gst_applicable, Number(f.gst_pct) || 0, !!f.tax_inclusive);

  async function save() {
    if (!f.category_id) { toast.error("Choose a category"); return; }
    if (!(Number(f.amount) > 0)) { toast.error("Amount must be greater than zero"); return; }
    setBusy(true);
    const { id, created_at: _c, updated_at: _u, ...payload } = f;
    const res = id ? await supabase.from("deal_expenses").update(payload).eq("id", id) : await supabase.from("deal_expenses").insert(payload);
    setBusy(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success("Expense saved"); onSaved(); onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{f.id ? "Edit expense" : "Add expense"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label>Category *</Label>
            <Select value={f.category_id || ""} onValueChange={(v) => set("category_id", v)}>
              <SelectTrigger aria-label="Expense category"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{(cats.data ?? []).filter((c) => c.active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><Label>Charged to</Label>
            <Select value={f.side ?? side} onValueChange={(v) => set("side", v as Side)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="supplier">Loading side</SelectItem><SelectItem value="buyer">Unloading side</SelectItem><SelectItem value="transport">Transport</SelectItem><SelectItem value="other">Other direct</SelectItem></SelectContent>
            </Select></div>
          <div className="space-y-1"><Label>Paid by</Label>
            <Select value={f.paid_by ?? "us"} onValueChange={(v) => set("paid_by", v)}>
              <SelectTrigger aria-label="Expense paid by"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="supplier">Seller</SelectItem><SelectItem value="buyer">Buyer</SelectItem><SelectItem value="us">Us</SelectItem></SelectContent>
            </Select></div>
          <div className="space-y-1"><Label htmlFor="exp-amount">Amount (₹) *</Label><Input id="exp-amount" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => set("amount", Number(e.target.value))} /></div>
          <div className="space-y-1"><Label>Date</Label><Input type="date" value={f.expense_date ?? ""} onChange={(e) => set("expense_date", e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Description</Label><Input value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Paid to (optional)</Label><PartySelect value={f.payee_party_id ?? null} onChange={(v) => set("payee_party_id", v)} placeholder="Labour contractor, broker…" /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">{f.paid_by === "supplier" ? "We owe the payee, but this amount is deducted from the supplier payment." : f.paid_by === "buyer" ? "We owe the payee, and this amount is added to the buyer’s bill." : "This amount is our expense and reduces deal profit."}</p>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={!!f.gst_applicable} onCheckedChange={(v) => set("gst_applicable", v)} />GST applicable</label>
          {f.gst_applicable && (<>
            <div className="space-y-1"><Label>GST %</Label><Input type="number" min={0} max={100} value={f.gst_pct ?? 0} onChange={(e) => set("gst_pct", Number(e.target.value))} /></div>
            <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={!!f.tax_inclusive} onCheckedChange={(v) => set("tax_inclusive", v)} />Amount includes tax</label>
            <div className="space-y-1"><Label>Invoice no.</Label><Input value={f.invoice_no ?? ""} onChange={(e) => set("invoice_no", e.target.value)} /></div>
            <div className="space-y-1"><Label>Invoice date</Label><Input type="date" value={f.invoice_date ?? ""} onChange={(e) => set("invoice_date", e.target.value || null)} /></div>
            <p className="text-xs text-muted-foreground sm:col-span-2">Taxable {inr(g.taxable)} + GST {inr(g.tax)} = {inr(g.taxable + g.tax)}</p>
          </>)}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>Save expense</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
