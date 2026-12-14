import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/crm/app-shell";
import { SettlementsList } from "@/components/crm/settlement-form";
import { PaymentDialog } from "@/components/crm/payment-form";
import { PaymentDetailDialog } from "@/components/crm/payment-detail";
import { PeriodFilter } from "@/components/crm/period-filter";
import { Empty, StatCard, StatusBadge } from "@/components/crm/ui-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, type PaymentSummary } from "@/lib/db";
import { exportToExcel } from "@/lib/export";
import { fmtDate, inr, labelize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { inRange, periodRange, type Period } from "@/lib/periods";

export const Route = createFileRoute("/payments")({
  head: () => pageHead("Payments", "Payments made and received, with deal allocations."),
  component: () => <AppShell title="Payments"><PaymentsBody /></AppShell>,
});

const IN_TYPES = ["buyer_receipt", "other_receipt"];

function PaymentsBody() {
  const qc = useQueryClient();
  const payments = useQuery(q.payments());
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("all");
  const [text, setText] = useState("");
  const [p, setP] = useState<{ period: Period; from: string; to: string }>({ period: "all", from: "", to: "" });
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [selected, setSelected] = useState<PaymentSummary | null>(null);
  const [reason, setReason] = useState("");

  const rows = useMemo(() => {
    const r = periodRange(p.period, p.from, p.to);
    const t = text.trim().toLowerCase();
    return (payments.data ?? []).filter((x) => (type === "all" || x.payment_type === type) && inRange(x.payment_date, r)
      && (!t || `${x.payment_no} ${x.party_name} ${x.remarks ?? ""} ${x.upi_ref ?? ""} ${x.bank_ref ?? ""}`.toLowerCase().includes(t)));
  }, [payments.data, type, text, p]);
  const live = rows.filter((x) => x.status !== "cancelled");
  const received = live.filter((x) => IN_TYPES.includes(x.payment_type ?? "")).reduce((s, x) => s + n(x.amount), 0);
  const paid = live.filter((x) => !IN_TYPES.includes(x.payment_type ?? "")).reduce((s, x) => s + n(x.amount), 0);

  async function cancel() {
    if (!cancelId) return;
    const { error } = await supabase.rpc("cancel_payment", { _payment_id: cancelId, _reason: reason.trim() || "Cancelled" });
    if (error) { toast.error(error.message); return; }
    toast.success("Payment cancelled and reversed");
    setCancelId(null); setReason(""); void qc.invalidateQueries();
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Received" value={inr(received)} tone="good" />
        <StatCard label="Paid out" value={inr(paid)} tone="bad" />
        <StatCard label="Net cash movement" value={inr(received - paid)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-56" placeholder="Search party, number, reference" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search payments" />
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="h-9 w-52" aria-label="Payment type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem><SelectItem value="supplier_payment">Payment to Supplier</SelectItem>
            <SelectItem value="buyer_receipt">Receipt from Buyer</SelectItem><SelectItem value="transporter_payment">Payment to Transporter</SelectItem>
            <SelectItem value="other_payment">Other Payment</SelectItem><SelectItem value="other_receipt">Other Receipt</SelectItem>
          </SelectContent>
        </Select>
        <PeriodFilter {...p} onChange={setP} />
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void exportToExcel("payments", [
            { header: "No", value: (x) => x.payment_no }, { header: "Date", value: (x) => fmtDate(x.payment_date) }, { header: "Type", value: (x) => labelize(x.payment_type) },
            { header: "Party", value: (x) => x.party_name }, { header: "Mode", value: (x) => labelize(x.mode) }, { header: "Account", value: (x) => x.account_name },
            { header: "Amount", value: (x) => n(x.amount) }, { header: "Allocated", value: (x) => n(x.allocated) }, { header: "Status", value: (x) => x.status },
          ], rows)}><Download className="h-4 w-4" />Excel</Button>
          <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Record payment</Button>
        </div>
      </div>
      {rows.length === 0 ? <Empty>No payments found. Record a payment or receipt to get started.</Empty> : (
        <div className="overflow-x-auto rounded-lg border bg-card"><Table>
          <TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Type</TableHead><TableHead>Party</TableHead><TableHead>Mode / Account</TableHead>
            <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">On account</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{rows.map((x) => (
            <TableRow key={x.id} className={x.status === "cancelled" ? "text-muted-foreground" : undefined}>
              <TableCell><div className="font-medium">{x.payment_no}</div><div className="text-xs text-muted-foreground">{fmtDate(x.payment_date)}</div></TableCell>
              <TableCell>{labelize(x.payment_type)}</TableCell>
              <TableCell>{x.party_id ? <Link to="/parties/$partyId" params={{ partyId: x.party_id }} className="text-primary">{x.party_name}</Link> : x.party_name}</TableCell>
              <TableCell>{labelize(x.mode)}<div className="text-xs text-muted-foreground">{x.account_name}{x.upi_ref || x.bank_ref ? ` · ${x.upi_ref ?? x.bank_ref}` : ""}</div></TableCell>
              <TableCell className={`text-right tabular-nums ${x.status === "cancelled" ? "line-through" : IN_TYPES.includes(x.payment_type ?? "") ? "text-success" : "text-loss"}`}>{inr(x.amount)}</TableCell>
              <TableCell className="text-right tabular-nums">{n(x.unallocated) > 0.005 ? inr(x.unallocated) : "—"}</TableCell>
              <TableCell><StatusBadge s={x.status} /></TableCell>
              <TableCell><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setSelected(x)}>Details / proof</Button>{x.status !== "cancelled" && x.id && <Button size="sm" variant="ghost" className="text-loss" onClick={() => setCancelId(x.id)}>Cancel</Button>}</div></TableCell>
            </TableRow>
          ))}</TableBody>
        </Table></div>
      )}
      <SettlementsList />
      <PaymentDialog open={open} onOpenChange={setOpen} />
      <PaymentDetailDialog payment={selected} onClose={() => setSelected(null)} />
      <Dialog open={cancelId !== null} onOpenChange={(o) => { if (!o) setCancelId(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel this payment?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The payment stays in the records as cancelled and its accounting entry is reversed.</p>
          <Input placeholder="Reason for cancelling" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for cancelling" />
          <DialogFooter><Button variant="outline" onClick={() => setCancelId(null)}>Keep payment</Button><Button variant="destructive" onClick={() => void cancel()}>Cancel payment</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
