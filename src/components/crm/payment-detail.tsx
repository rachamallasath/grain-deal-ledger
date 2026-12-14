import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { q, n, type PaymentSummary } from "@/lib/db";
import { fmtDate, inr, labelize } from "@/lib/format";
import { DocumentsPanel } from "./documents-panel";
import { openItemsFor } from "./payment-form";
import { Field, StatusBadge } from "./ui-bits";

/** Payment details: where the money is linked, changing those links, and attached papers. */
export function PaymentDetailDialog({ payment, onClose }: { payment: PaymentSummary | null; onClose: () => void }) {
  const qc = useQueryClient();
  const id = payment?.id ?? "";
  const allocs = useQuery({ ...q.allocations(id), enabled: !!id });
  const deals = useQuery(q.deals());
  const trucks = useQuery(q.allTrucks());
  const [alloc, setAlloc] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAlloc(Object.fromEntries((allocs.data ?? []).map((a) => [`${a.deal_id}|${a.truck_id ?? ""}`, String(a.amount)])));
  }, [allocs.data, id]);

  if (!payment) return null;
  const cancelled = payment.status === "cancelled";
  const items = openItemsFor(payment.payment_type, payment.party_id, deals.data ?? [], trucks.data ?? []);
  for (const a of allocs.data ?? []) {
    const key = `${a.deal_id}|${a.truck_id ?? ""}`;
    if (!items.some((i) => i.key === key)) items.push({ key, label: a.deals?.deal_no ?? "Deal", due: 0 });
  }
  const amount = n(payment.amount);
  const total = Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0);

  async function save() {
    if (total > amount + 0.001) { toast.error("Linked amount is more than the payment"); return; }
    setBusy(true);
    const list = Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([k, v]) => {
      const [deal_id, truck_id] = k.split("|"); return { deal_id: deal_id ?? "", truck_id: truck_id || null, amount: Number(v) };
    });
    const { error } = await supabase.rpc("allocate_payment", { _payment_id: id, _allocations: list });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Deal links updated");
    void qc.invalidateQueries();
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="flex flex-wrap items-center gap-2">{payment.payment_no}<StatusBadge s={payment.status} /></DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Type">{labelize(payment.payment_type)}</Field><Field label="Party">{payment.party_name}</Field><Field label="Amount">{inr(amount)}</Field>
          <Field label="Date">{fmtDate(payment.payment_date)}</Field><Field label="Mode">{labelize(payment.mode)}</Field><Field label="Account">{payment.account_name}</Field>
          <Field label="Reference">{payment.upi_ref ?? payment.bank_ref ?? "—"}</Field><Field label="Remarks">{payment.remarks ?? "—"}</Field>
          {cancelled && <Field label="Cancelled">{fmtDate(payment.cancelled_at)} · {payment.cancel_reason}</Field>}
        </div>
        <div className="rounded-md border p-3">
          <p className="mb-2 text-sm font-medium">Linked to deals</p>
          {items.length === 0 ? <p className="text-xs text-muted-foreground">No deals for this party. The full amount stays on account.</p> : (
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {items.map((it) => (
                <div key={it.key} className="grid grid-cols-[minmax(0,1fr)_auto_7rem] items-center gap-2 text-sm">
                  <span className="truncate">{it.label}</span><span className="text-xs text-muted-foreground">due {inr(it.due)}</span>
                  <Input className="h-8" type="number" min={0} step="0.01" disabled={cancelled} aria-label={`Amount for ${it.label}`}
                    value={alloc[it.key] ?? ""} onChange={(e) => setAlloc((p) => ({ ...p, [it.key]: e.target.value }))} />
                </div>
              ))}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Linked {inr(total)} · On account {inr(Math.max(amount - total, 0))}</p>
            {!cancelled && items.length > 0 && <Button size="sm" onClick={() => void save()} disabled={busy}>Save links</Button>}
          </div>
        </div>
        <DocumentsPanel link={{ payment_id: id }} />
      </DialogContent>
    </Dialog>
  );
}
