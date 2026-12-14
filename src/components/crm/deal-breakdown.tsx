import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, type DealSummary, type TruckSummary } from "@/lib/db";
import { fmtDate, inr, kg } from "@/lib/format";
import { Section } from "./ui-bits";
import { isWeightUnit, unitInfo, quantityLabel } from "@/lib/measurement-units";

type Expense = { id: string | null; side: string | null; paid_by: string | null; payer: string | null; category_name: string | null; description: string | null; expense_date: string | null; taxable: number | null; tax: number | null; total: number | null; payee_name: string | null };
type Line = { label: string; detail?: string; amount: number };
type Key = string;

const unitWord = (u: string | null | undefined) => unitInfo(u).short;
const perUnit = (u: string | null | undefined) => unitInfo(u).scale;
const who = (v: string | null | undefined) => (v === "supplier" ? "Seller" : v === "buyer" ? "Buyer" : "Us");

/** Profit summary and receivables/payables where every row opens the items and working behind its figure. */
export function DealBreakdown({ d, trucks, expenses }: { d: DealSummary; trucks: TruckSummary[]; expenses: Expense[] }) {
  const adj = useQuery(q.adjustments({ deal_id: d.id ?? "" }));
  const cross = useQuery(q.crossDues(d.id ?? ""));
  const settled = useQuery(q.settlements({ deal_id: d.id ?? "" }));
  const [open, setOpen] = useState<Key | null>(null);
  const live = trucks.filter((t) => t.status !== "cancelled");
  const ours = (side: string) => expenses.filter((e) => e.side === side && e.paid_by === "us");
  const expLines = (rows: Expense[]): Line[] => rows.map((e) => ({
    label: `${e.category_name ?? "Expense"}${e.description ? ` — ${e.description}` : ""}`,
    detail: `${fmtDate(e.expense_date)}${e.payee_name ? ` · paid to ${e.payee_name}` : ""}${n(e.tax) ? ` · ${inr(e.taxable)} + GST ${inr(e.tax)}` : ""}`,
    amount: n(e.total),
  }));
  const weightLines = (side: "p" | "s"): Line[] => live.map((t) => {
    const weightBased = isWeightUnit(d.quantity_unit);
    const w = weightBased ? (side === "p" ? n(t.supplier_net_kg) : n(t.buyer_net_kg)) : (side === "p" ? n(t.supplier_quantity) : n(t.buyer_quantity));
    const rate = side === "p" ? n(d.purchase_rate) : n(d.selling_rate);
    const u = side === "p" ? d.purchase_rate_unit : d.selling_rate_unit;
    if (!weightBased) return { label: `Truck ${t.vehicle_no ?? ""}`, detail: `${quantityLabel(w, d.quantity_unit)} × ${inr(rate)} / ${unitInfo(d.quantity_unit).singular}`, amount: w * rate };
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

  /** Charges this side bears that someone else paid (+), less charges this side paid for someone else (−). */
  const recovery = (side: string): Line[] => [
    ...freightLines((t) => t.paid_by === side && t.payer !== side),
    ...expLines(expenses.filter((e) => e.paid_by === side && e.payer !== side)),
    ...[...freightLines((t) => t.payer === side && t.paid_by !== side), ...expLines(expenses.filter((e) => e.payer === side && e.paid_by !== side))]
      .map((l) => ({ ...l, label: `${l.label} (paid by them for ${side === "supplier" ? "the seller's" : "the buyer's"} counterpart)`, amount: -l.amount })),
  ];
  const pairLabel = (borne: string | null, payer: string | null) =>
    borne === "us" ? `We owe ${who(payer)}` : payer === "us" ? `${who(borne)} owes us` : `${who(borne)} owes ${who(payer)}`;
  const pairNote = (borne: string | null, payer: string | null) =>
    borne === "us" ? `${who(payer)} paid a cost that is ours, so it is credited to ${who(payer)}'s balance with us.`
      : payer === "us" ? `We paid a charge ${who(borne)} bears, so it is added to what ${who(borne)} settles with us.`
      : `${who(payer)} paid a charge ${who(borne)} bears. It is settled through us: charged to ${who(borne)} and credited to ${who(payer)}.`;
  const crossRows = (cross.data ?? []).filter((c) => n(c.amount) > 0).map((c) => ({ key: `Between: ${pairLabel(c.borne, c.payer)}`, c }));
  const liveSettled = (settled.data ?? []).filter((s) => s.status !== "cancelled");
  const directLines = (role: "supplier" | "buyer"): Line[] => liveSettled.flatMap((s) => {
    const party = role === "supplier" ? d.supplier_id : d.buyer_id;
    const got = s.to_party_id === party && s.to_deal_id === d.id && !s.to_truck_id;
    const gave = s.from_party_id === party && s.from_deal_id === d.id && !s.from_truck_id;
    if (!got && !gave) return [];
    const label = got ? `Paid directly by ${s.from_party_name ?? ""} (${s.settlement_no ?? ""})` : `Paid directly to ${s.to_party_name ?? ""} (${s.settlement_no ?? ""})`;
    // seller: receiving reduces what we owe; buyer: paying reduces what they owe us
    const sign = role === "supplier" ? (got ? -1 : 1) : (gave ? -1 : 1);
    return [{ label, detail: `${fmtDate(s.settlement_date)}${s.description ? ` · ${s.description}` : ""} · no cash through us`, amount: sign * n(s.amount) }];
  });

  const items: Record<Key, { title: string; total: number; lines: Line[]; note?: string }> = {
    Sales: { title: "Sales", total: n(d.sales_amount), lines: weightLines("s"), note: "Buyer's net (unloaded) quantity × sale rate." },
    Purchase: { title: "Purchase", total: -n(d.purchase_amount), lines: weightLines("p").map((l) => ({ ...l, amount: -l.amount })), note: "Seller's net (loaded) quantity × purchase rate." },
    "Our loading expenses": { title: "Our loading expenses", total: -n(d.loading_exp), lines: expLines(ours("supplier")).map((l) => ({ ...l, amount: -l.amount })) },
    "Our unloading expenses": { title: "Our unloading expenses", total: -n(d.unloading_exp), lines: expLines(ours("buyer")).map((l) => ({ ...l, amount: -l.amount })) },
    "Our transport charges": { title: "Our transport charges", total: -n(d.transport_exp), lines: [...freightLines((t) => t.paid_by === "us"), ...expLines(ours("transport"))].map((l) => ({ ...l, amount: -l.amount })) },
    "Our other expenses": { title: "Our other expenses", total: -n(d.other_exp), lines: expLines(ours("other")).map((l) => ({ ...l, amount: -l.amount })) },
    "Other adjustments": { title: "Other adjustments", total: n(d.adjustment_net), lines: adjLines, note: "Debit to a party adds to profit; credit reduces it." },
    "Receivable from buyer": { title: "Receivable from buyer", total: n(d.buyer_balance), lines: [
      { label: "Sales amount", amount: n(d.sales_amount) }, ...gst(d.s_gst_applicable, d.s_gst_pct, d.sales_tax),
      ...recovery("buyer").map((l) => ({ ...l, label: `${l.amount < 0 ? "Credited" : "Added to bill"}: ${l.label}` })),
      { label: "Received so far", amount: -n(d.buyer_received) }, ...directLines("buyer")] },
    "Payable to seller": { title: "Payable to seller", total: n(d.supplier_balance), lines: [
      { label: "Purchase amount", amount: n(d.purchase_amount) }, ...gst(d.p_gst_applicable, d.p_gst_pct, d.purchase_tax),
      ...recovery("supplier").map((l) => ({ ...l, label: `${l.amount < 0 ? "Credited" : "Deducted"}: ${l.label}`, amount: -l.amount })),
      { label: "Paid so far", amount: -n(d.supplier_paid) }, ...directLines("supplier")] },
    "Payable to transporters": { title: "Payable to transporters", total: n(d.transport_balance), lines: [
      ...freightLines((t) => (t.payer ?? "us") === "us"),
      { label: "Paid so far", amount: -n(d.transport_paid) }] },
    "Payable for other expenses": { title: "Payable for other expenses", total: Math.max(n(d.expense_payable) - n(d.other_paid), 0), lines: [
      ...expLines(expenses.filter((e) => (e.payer ?? "us") === "us")), { label: "Paid so far", amount: -n(d.other_paid) }],
      note: "Expenses owed to labour, brokers and other payees." },
  };

  for (const { key, c } of crossRows) {
    items[key] = { title: key, total: n(c.amount), note: pairNote(c.borne, c.payer), lines: [
      ...freightLines((t) => t.paid_by === c.borne && t.payer === c.payer),
      ...expLines(expenses.filter((e) => e.paid_by === c.borne && e.payer === c.payer))] };
  }
  const directKey = "Paid directly between parties";
  if (liveSettled.length > 0) {
    items[directKey] = { title: directKey, total: liveSettled.reduce((s, x) => s + n(x.amount), 0), note: "One party paid another on our behalf. No cash passed through us; both balances with us were adjusted.",
      lines: liveSettled.map((s) => ({ label: `${s.settlement_no ?? ""} — ${s.from_party_name ?? ""} paid ${s.to_party_name ?? ""}`,
        detail: `${fmtDate(s.settlement_date)}${s.from_deal_no && s.from_deal_no !== s.to_deal_no ? ` · payer's deal ${s.from_deal_no}` : ""}${s.to_deal_no && s.from_deal_no !== s.to_deal_no ? ` · receiver's deal ${s.to_deal_no}` : ""}${s.description ? ` · ${s.description}` : ""}`, amount: n(s.amount) })) };
  }

  const toggle = (k: Key) => setOpen((o) => (o === k ? null : k));
  const detail = (k: Key) => {
    const cur = items[k];
    if (!cur) return null;
    const sum = cur.lines.reduce((s, l) => s + l.amount, 0);
    return (
      <div className="mb-2 rounded-md border bg-muted/30 p-2">
        {cur.note && <p className="mb-1 text-xs text-muted-foreground">{cur.note}</p>}
        {cur.lines.length === 0 ? <p className="text-xs text-muted-foreground">Nothing recorded for this yet.</p> : (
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
        {cur.lines.length > 0 && Math.abs(sum - cur.total) > 0.5 && <p className="mt-1 text-xs text-muted-foreground">The total comes from the accounts and includes rounding or items not listed here ({inr(cur.total - sum)}).</p>}
      </div>
    );
  };
  const row = (label: Key) => (
    <div key={label}>
      <button type="button" aria-expanded={open === label} onClick={() => toggle(label)} className="group flex w-full items-center justify-between gap-2 border-b py-1 text-left hover:bg-muted/50">
        <span className="flex items-center gap-1 text-muted-foreground"><ChevronRight className={`h-3.5 w-3.5 shrink-0 no-print transition-transform ${open === label ? "rotate-90" : ""}`} />{label.replace(/^Between: /, "")}</span>
        <span className="tabular-nums">{inr(items[label]?.total)}</span>
      </button>
      {open === label && detail(label)}
    </div>
  );
  const parts: Key[] = ["Sales", "Purchase", "Our loading expenses", "Our unloading expenses", "Our transport charges", "Our other expenses", "Other adjustments"];

  return (
    <>
      <Section title="Profit summary">
        <div className="grid gap-y-1 text-sm">
          {parts.map(row)}
          <button type="button" aria-expanded={open === "Net profit"} onClick={() => toggle("Net profit")} className="flex justify-between py-1 text-left font-semibold hover:bg-muted/50">
            <span className="flex items-center gap-1"><ChevronRight className={`h-3.5 w-3.5 shrink-0 no-print transition-transform ${open === "Net profit" ? "rotate-90" : ""}`} />Net profit{d.is_final ? "" : " (estimate until all trucks are delivered)"}</span>
            <span className={n(d.net_profit) < 0 ? "tabular-nums text-loss" : "tabular-nums text-success"}>{inr(d.net_profit)}</span>
          </button>
          {open === "Net profit" && (
            <div className="mb-2 rounded-md border bg-muted/30 p-2">
              <Table><TableBody>
                {parts.map((k) => (
                  <TableRow key={k} className="cursor-pointer" onClick={() => setOpen(k)}><TableCell>{k}</TableCell><TableCell className="text-right tabular-nums">{inr(items[k]?.total)}</TableCell></TableRow>
                ))}
                <TableRow className="font-semibold"><TableCell>Net profit</TableCell><TableCell className="text-right tabular-nums">{inr(d.net_profit)}</TableCell></TableRow>
              </TableBody></Table>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Click any row to see how it is worked out. Only costs we bear are counted; charges borne by the seller or buyer are settled in their balances below.</p>
      </Section>
      <Section title="Receivables and payables">
        <div className="grid gap-y-1 text-sm">
          {(["Receivable from buyer", "Payable to seller", "Payable to transporters", "Payable for other expenses"] as Key[]).map(row)}
        </div>
      </Section>
      <Section title="Between parties">
        {crossRows.length === 0 && liveSettled.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing between the parties on this deal. A row appears here when one side pays a charge another side bears, or when one party pays another directly.</p>
        ) : (
          <div className="grid gap-y-1 text-sm">
            {crossRows.map((r) => row(r.key))}
            {liveSettled.length > 0 && row(directKey)}
          </div>
        )}
      </Section>
    </>
  );
}
