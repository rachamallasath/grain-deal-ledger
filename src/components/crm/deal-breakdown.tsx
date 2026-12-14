import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, type DealSummary, type TruckSummary } from "@/lib/db";
import { fmtDate, inr, kg } from "@/lib/format";
import { Section } from "./ui-bits";

type Expense = { id: string | null; side: string | null; paid_by: string | null; category_name: string | null; description: string | null; expense_date: string | null; taxable: number | null; tax: number | null; total: number | null; payee_name: string | null };
type Line = { label: string; detail?: string; amount: number };
type Key = string;

const unitWord = (u: string | null | undefined) => (u === "mt" ? "MT" : "Qtl");
const perUnit = (u: string | null | undefined) => (u === "mt" ? 1000 : 100);
const who = (v: string | null | undefined) => (v === "supplier" ? "Seller" : v === "buyer" ? "Buyer" : "Us");

/** Profit summary and receivables/payables where every row opens the items and working behind its figure. */
export function DealBreakdown({ d, trucks, expenses }: { d: DealSummary; trucks: TruckSummary[]; expenses: Expense[] }) {
  const adj = useQuery(q.adjustments({ deal_id: d.id ?? "" }));
  const [open, setOpen] = useState<Key | null>(null);
  const live = trucks.filter((t) => t.status !== "cancelled");
  const ours = (side: string) => expenses.filter((e) => e.side === side && e.paid_by === "us");
  const expLines = (rows: Expense[]): Line[] => rows.map((e) => ({
    label: `${e.category_name ?? "Expense"}${e.description ? ` — ${e.description}` : ""}`,
    detail: `${fmtDate(e.expense_date)}${e.payee_name ? ` · paid to ${e.payee_name}` : ""}${n(e.tax) ? ` · ${inr(e.taxable)} + GST ${inr(e.tax)}` : ""}`,
    amount: n(e.total),
  }));
  const weightLines = (side: "p" | "s"): Line[] => live.map((t) => {
    const w = side === "p" ? n(t.supplier_net_kg) : n(t.buyer_net_kg);
    const rate = side === "p" ? n(d.purchase_rate) : n(d.selling_rate);
    const u = side === "p" ? d.purchase_rate_unit : d.selling_rate_unit;
    return { label: `Truck ${t.vehicle_no ?? ""}`, detail: w ? `${kg(w)} ÷ ${perUnit(u)} = ${(w / perUnit(u)).toLocaleString("en-IN")} ${unitWord(u)} × ${inr(rate)} / ${unitWord(u)}` : "weight not entered yet", amount: (w / perUnit(u)) * rate };
  });
  const freightLines = (filter: (t: TruckSummary) => boolean): Line[] => live.filter(filter).map((t) => {
    const qty = n(t.freight_qty_kg ?? t.buyer_net_kg);
    return { label: `Freight ${t.vehicle_no ?? ""}${t.transporter_name ? ` · ${t.transporter_name}` : ""}`,
      detail: t.freight_rate != null ? `${kg(qty)} ÷ ${perUnit(t.freight_rate_unit)} × ${inr(t.freight_rate)} / ${unitWord(t.freight_rate_unit)} · borne by ${who(t.paid_by)}` : `entered directly · borne by ${who(t.paid_by)}`,
      amount: n(t.freight_amount) };
  });
  const adjLines: Line[] = (adj.data ?? []).filter((a) => a.status !== "cancelled").map((a) => ({
    label: `${a.adj_no ?? "Adjustment"} — ${a.description ?? ""}`, detail: `${fmtDate(a.adj_date)} · ${a.treatment === "debit" ? "debit" : "credit"} ${a.party_name ?? ""}`,
    amount: a.treatment === "debit" ? n(a.amount) : -n(a.amount) }));
  const gst = (applicable: boolean | null, pct: number | null, tax: number | null): Line[] => applicable ? [{ label: `GST ${n(pct)}%`, amount: n(tax) }] : [];

  const recovery = (side: string) => [
    ...freightLines((t) => t.paid_by === side),
    ...expLines(expenses.filter((e) => e.paid_by === side)),
  ];

  const items: Record<Key, { title: string; total: number; lines: Line[]; note?: string }> = {
    Sales: { title: "Sales", total: n(d.sales_amount), lines: weightLines("s"), note: "Buyer's net (unloaded) weight × sale rate." },
    Purchase: { title: "Purchase", total: -n(d.purchase_amount), lines: weightLines("p").map((l) => ({ ...l, amount: -l.amount })), note: "Seller's net (loaded) weight × purchase rate." },
    "Our loading expenses": { title: "Our loading expenses", total: -n(d.loading_exp), lines: expLines(ours("supplier")).map((l) => ({ ...l, amount: -l.amount })) },
    "Our unloading expenses": { title: "Our unloading expenses", total: -n(d.unloading_exp), lines: expLines(ours("buyer")).map((l) => ({ ...l, amount: -l.amount })) },
    "Our transport charges": { title: "Our transport charges", total: -n(d.transport_exp), lines: [...freightLines((t) => t.paid_by === "us"), ...expLines(ours("transport"))].map((l) => ({ ...l, amount: -l.amount })) },
    "Our other expenses": { title: "Our other expenses", total: -n(d.other_exp), lines: expLines(ours("other")).map((l) => ({ ...l, amount: -l.amount })) },
    "Other adjustments": { title: "Other adjustments", total: n(d.adjustment_net), lines: adjLines, note: "Debit to a party adds to profit; credit reduces it." },
    "Receivable from buyer": { title: "Receivable from buyer", total: n(d.buyer_balance), lines: [
      { label: "Sales amount", amount: n(d.sales_amount) }, ...gst(d.s_gst_applicable, d.s_gst_pct, d.sales_tax),
      ...recovery("buyer").map((l) => ({ ...l, label: `Added to bill: ${l.label}` })),
      { label: "Received so far", amount: -n(d.buyer_received) }] },
    "Payable to seller": { title: "Payable to seller", total: n(d.supplier_balance), lines: [
      { label: "Purchase amount", amount: n(d.purchase_amount) }, ...gst(d.p_gst_applicable, d.p_gst_pct, d.purchase_tax),
      ...recovery("supplier").map((l) => ({ ...l, label: `Deducted: ${l.label}`, amount: -l.amount })),
      { label: "Paid so far", amount: -n(d.supplier_paid) }] },
    "Payable to transporters": { title: "Payable to transporters", total: n(d.transport_balance), lines: [
      ...freightLines(() => true), ...expLines(expenses.filter((e) => e.side === "transport")),
      { label: "Paid so far", amount: -n(d.transport_paid) }] },
    "Payable for other expenses": { title: "Payable for other expenses", total: Math.max(n(d.expense_payable) - n(d.other_paid), 0), lines: [
      ...expLines(expenses.filter((e) => e.side !== "transport")), { label: "Paid so far", amount: -n(d.other_paid) }],
      note: "Expenses owed to labour, brokers and other payees." },
  };

  const row = (label: Key) => (
    <button key={label} type="button" onClick={() => setOpen(label)} className="group flex w-full items-center justify-between gap-2 border-b py-1 text-left hover:bg-muted/50">
      <span className="flex items-center gap-1 text-muted-foreground"><ChevronRight className="h-3.5 w-3.5 shrink-0 no-print" />{label}</span>
      <span className="tabular-nums">{inr(items[label]?.total)}</span>
    </button>
  );
  const cur = open ? items[open] : null;
  const sum = cur ? cur.lines.reduce((s, l) => s + l.amount, 0) : 0;

  return (
    <>
      <Section title="Profit summary">
        <div className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {["Sales", "Purchase", "Our loading expenses", "Our unloading expenses", "Our transport charges", "Our other expenses", "Other adjustments"].map(row)}
          <button type="button" onClick={() => setOpen("Net profit")} className="flex justify-between py-1 text-left font-semibold hover:bg-muted/50 sm:col-span-2">
            <span>Net profit{d.is_final ? "" : " (estimate until all trucks are delivered)"}</span>
            <span className={n(d.net_profit) < 0 ? "tabular-nums text-loss" : "tabular-nums text-success"}>{inr(d.net_profit)}</span>
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Click any row to see how it is worked out. Only costs we bear are counted; charges borne by the seller or buyer are settled in their balances below.</p>
      </Section>
      <Section title="Receivables and payables">
        <div className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          {["Receivable from buyer", "Payable to seller", "Payable to transporters", "Payable for other expenses"].map(row)}
        </div>
      </Section>
      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{open === "Net profit" ? "Net profit" : cur?.title}</DialogTitle></DialogHeader>
          {open === "Net profit" ? (
            <Table><TableBody>
              {["Sales", "Purchase", "Our loading expenses", "Our unloading expenses", "Our transport charges", "Our other expenses", "Other adjustments"].map((k) => (
                <TableRow key={k} className="cursor-pointer" onClick={() => setOpen(k)}><TableCell>{k}</TableCell><TableCell className="text-right tabular-nums">{inr(items[k]?.total)}</TableCell></TableRow>
              ))}
              <TableRow className="font-semibold"><TableCell>Net profit</TableCell><TableCell className="text-right tabular-nums">{inr(d.net_profit)}</TableCell></TableRow>
            </TableBody></Table>
          ) : cur && (
            <>
              {cur.note && <p className="text-sm text-muted-foreground">{cur.note}</p>}
              {cur.lines.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded for this yet.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {cur.lines.map((l, i) => (
                      <TableRow key={i}><TableCell><div>{l.label}</div>{l.detail && <div className="text-xs text-muted-foreground">{l.detail}</div>}</TableCell>
                        <TableCell className="text-right tabular-nums">{inr(l.amount)}</TableCell></TableRow>
                    ))}
                    <TableRow className="font-semibold"><TableCell>Total</TableCell><TableCell className="text-right tabular-nums">{inr(cur.total)}</TableCell></TableRow>
                  </TableBody>
                </Table>
              )}
              {cur.lines.length > 0 && Math.abs(sum - cur.total) > 0.5 && <p className="text-xs text-muted-foreground">The total comes from the accounts and includes rounding or items not listed here ({inr(cur.total - sum)}).</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
