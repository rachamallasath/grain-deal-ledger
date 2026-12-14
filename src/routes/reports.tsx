import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { Download, Printer } from "lucide-react";
import { AppShell } from "@/components/crm/app-shell";
import { PeriodFilter } from "@/components/crm/period-filter";
import { Empty, Section } from "@/components/crm/ui-bits";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n } from "@/lib/db";
import { exportToExcel } from "@/lib/export";
import { fmtDate, inr, labelize, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { isWeightUnit, quantityLabel, unitInfo } from "@/lib/measurement-units";
import { inRange, periodRange, type Period } from "@/lib/periods";

export const Route = createFileRoute("/reports")({
  validateSearch: z.object({ r: z.string().optional() }),
  head: () => pageHead("Reports", "Profit, outstanding, shortage, expense, GST and cash reports with Excel and PDF export."),
  component: () => <AppShell title="Reports"><ReportsBody /></AppShell>,
});

type Row = Record<string, string | number>;
type Col = { h: string; k: string; t?: "money" | "num" };
const REPORTS = [
  ["deal_profit", "Deal-wise profit"], ["monthly", "Monthly profit summary"], ["commodity", "Commodity-wise profit"],
  ["supplier", "Supplier-wise purchases"], ["buyer", "Buyer-wise sales"], ["receivable", "Outstanding receivables"],
  ["payable", "Outstanding payables"], ["party_balances", "All party balances"], ["freight", "Transporter freight"],
  ["shortage", "Truck-wise shortage"], ["expenses", "Expense register"], ["expense_cat", "Expenses by category"],
  ["payments", "Payment register"], ["cash", "Cash & bank balances"], ["gst", "GST summary"],
] as const;

function sumBy<T>(rows: T[], key: (r: T) => string, fields: Record<string, (r: T) => number>): Row[] {
  const m = new Map<string, Row>();
  for (const r of rows) {
    const k = key(r);
    let a = m.get(k);
    if (!a) { a = { name: k }; m.set(k, a); }
    for (const [f, fn] of Object.entries(fields)) a[f] = Number(a[f] ?? 0) + fn(r);
  }
  return [...m.values()].sort((x, y) => String(x["name"]).localeCompare(String(y["name"])));
}

function ReportsBody() {
  const { r } = Route.useSearch();
  const nav = Route.useNavigate();
  const key = REPORTS.find((x) => x[0] === r)?.[0] ?? "deal_profit";
  const title = REPORTS.find((x) => x[0] === key)?.[1] ?? "";
  const [p, setP] = useState<{ period: Period; from: string; to: string }>({ period: "fy", from: "", to: "" });
  const deals = useQuery(q.deals());
  const trucks = useQuery(q.allTrucks());
  const expenses = useQuery(q.allExpenses());
  const payments = useQuery(q.payments());
  const parties = useQuery(q.parties());
  const accounts = useQuery(q.accountBalances());

  const { cols, rows, dated } = useMemo((): { cols: Col[]; rows: Row[]; dated: boolean } => {
    const range = periodRange(p.period, p.from, p.to);
    const ds = (deals.data ?? []).filter((d) => d.status !== "cancelled" && inRange(d.deal_date, range));
    const dealById = new Map(ds.map((d) => [d.id, d]));
    const profitFields = {
      deals: () => 1, qty: (d: (typeof ds)[number]) => n(d.delivered_quantity), purchase: (d: (typeof ds)[number]) => n(d.purchase_amount),
      sales: (d: (typeof ds)[number]) => n(d.sales_amount), expenses: (d: (typeof ds)[number]) => n(d.loading_exp) + n(d.unloading_exp) + n(d.transport_exp) + n(d.other_exp),
      profit: (d: (typeof ds)[number]) => n(d.net_profit),
    };
    const profitCols = (first: string): Col[] => [{ h: first, k: "name" }, { h: "Deals", k: "deals", t: "num" }, { h: "Delivered quantity", k: "qty", t: "num" },
      { h: "Purchase", k: "purchase", t: "money" }, { h: "Sales", k: "sales", t: "money" }, { h: "Expenses", k: "expenses", t: "money" }, { h: "Net profit", k: "profit", t: "money" }];
    switch (key) {
      case "deal_profit": return { dated: true, cols: [{ h: "Deal", k: "deal" }, { h: "Date", k: "date" }, { h: "Commodity", k: "commodity" }, { h: "Supplier", k: "supplier" }, { h: "Buyer", k: "buyer" },
        { h: "Unit", k: "unit" }, { h: "Loaded quantity", k: "loaded", t: "num" }, { h: "Delivered quantity", k: "delivered", t: "num" }, { h: "Purchase", k: "purchase", t: "money" }, { h: "Sales", k: "sales", t: "money" },
        { h: "Expenses", k: "expenses", t: "money" }, { h: "Net profit", k: "profit", t: "money" }, { h: "Basis", k: "basis" }],
        rows: ds.map((d) => ({ deal: d.deal_no ?? "", date: fmtDate(d.deal_date), commodity: d.commodity_name ?? "", supplier: d.supplier_name ?? "", buyer: d.buyer_name ?? "",
          unit: unitInfo(d.quantity_unit).short, loaded: n(d.loaded_quantity), delivered: n(d.delivered_quantity), purchase: n(d.purchase_amount), sales: n(d.sales_amount),
          expenses: n(d.loading_exp) + n(d.unloading_exp) + n(d.transport_exp) + n(d.other_exp), profit: n(d.net_profit), basis: d.is_final ? "Final" : "Estimate" })) };
      case "monthly": return { dated: true, cols: profitCols("Month"), rows: sumBy(ds, (d) => `${(d.deal_date ?? "").slice(0, 7)} · ${unitInfo(d.quantity_unit).short}`, profitFields) };
      case "commodity": return { dated: true, cols: profitCols("Commodity"), rows: sumBy(ds, (d) => `${d.commodity_name ?? "—"} · ${unitInfo(d.quantity_unit).short}`, profitFields) };
      case "supplier": return { dated: true, cols: [{ h: "Supplier", k: "name" }, { h: "Deals", k: "deals", t: "num" }, { h: "Loaded quantity", k: "qty", t: "num" }, { h: "Purchase incl. GST", k: "total", t: "money" }, { h: "Paid", k: "paid", t: "money" }, { h: "Balance due", k: "due", t: "money" }],
        rows: sumBy(ds, (d) => `${d.supplier_name ?? "—"} · ${unitInfo(d.quantity_unit).short}`, { deals: () => 1, qty: (d) => n(d.loaded_quantity), total: (d) => n(d.purchase_total), paid: (d) => n(d.supplier_paid), due: (d) => n(d.supplier_balance) }) };
      case "buyer": return { dated: true, cols: [{ h: "Buyer", k: "name" }, { h: "Deals", k: "deals", t: "num" }, { h: "Delivered quantity", k: "qty", t: "num" }, { h: "Sales incl. GST", k: "total", t: "money" }, { h: "Received", k: "paid", t: "money" }, { h: "Balance due", k: "due", t: "money" }],
        rows: sumBy(ds, (d) => `${d.buyer_name ?? "—"} · ${unitInfo(d.quantity_unit).short}`, { deals: () => 1, qty: (d) => n(d.delivered_quantity), total: (d) => n(d.sales_total), paid: (d) => n(d.buyer_received), due: (d) => n(d.buyer_balance) }) };
      case "receivable": case "payable": case "party_balances": {
        const list = (parties.data ?? []).filter((x) => key === "party_balances" ? Math.abs(n(x.balance)) > 0.005 : key === "receivable" ? n(x.balance) > 0.005 : n(x.balance) < -0.005);
        return { dated: false, cols: [{ h: "Party", k: "name" }, { h: "Type", k: "type" }, { h: "City", k: "city" }, { h: "Mobile", k: "mobile" },
          ...(key === "party_balances" ? [{ h: "Receivable", k: "rec", t: "money" as const }, { h: "Payable", k: "pay", t: "money" as const }] : [{ h: "Amount", k: key === "receivable" ? "rec" : "pay", t: "money" as const }])],
          rows: list.map((x) => ({ name: x.name ?? "", type: (x.roles ?? []).map(labelize).join(", "), city: x.city ?? "", mobile: x.mobile ?? "", rec: Math.max(n(x.balance), 0), pay: Math.max(-n(x.balance), 0) })) };
      }
      case "freight": return { dated: true, cols: [{ h: "Transporter", k: "name" }, { h: "Trucks", k: "trucks", t: "num" }, { h: "Loaded quantity", k: "qty", t: "num" }, { h: "Freight", k: "freight", t: "money" }, { h: "Paid", k: "paid", t: "money" }, { h: "Balance due", k: "due", t: "money" }],
        rows: sumBy((trucks.data ?? []).filter((t) => t.status !== "cancelled" && dealById.has(t.deal_id)), (t) => `${t.transporter_name ?? "No transporter"} · ${unitInfo(dealById.get(t.deal_id)?.quantity_unit).short}`,
          { trucks: () => 1, qty: (t) => { const unit = dealById.get(t.deal_id)?.quantity_unit; return isWeightUnit(unit) ? n(t.supplier_net_kg)/unitInfo(unit).scale : n(t.supplier_quantity); }, freight: (t) => n(t.freight_amount), paid: (t) => n(t.freight_paid), due: (t) => n(t.freight_amount) - n(t.freight_paid) }) };
      case "shortage": return { dated: true, cols: [{ h: "Deal", k: "deal" }, { h: "Vehicle", k: "vehicle" }, { h: "Transporter", k: "transporter" }, { h: "Supplier", k: "supplier" }, { h: "Buyer", k: "buyer" },
        { h: "Loaded quantity", k: "loaded" }, { h: "Delivered quantity", k: "delivered" }, { h: "Shortage", k: "short" }, { h: "Shortage %", k: "pct" }],
        rows: (trucks.data ?? []).filter((t) => (isWeightUnit(dealById.get(t.deal_id)?.quantity_unit) ? t.buyer_net_kg : t.buyer_quantity) != null && t.status !== "cancelled" && dealById.has(t.deal_id)).map((t) => { const d = dealById.get(t.deal_id); return {
          deal: d?.deal_no ?? "", vehicle: t.vehicle_no ?? "", transporter: t.transporter_name ?? "", supplier: d?.supplier_name ?? "", buyer: d?.buyer_name ?? "",
          loaded: quantityLabel(isWeightUnit(d?.quantity_unit) ? n(t.supplier_net_kg)/unitInfo(d?.quantity_unit).scale : t.supplier_quantity,d?.quantity_unit), delivered: quantityLabel(isWeightUnit(d?.quantity_unit) ? n(t.buyer_net_kg)/unitInfo(d?.quantity_unit).scale : t.buyer_quantity,d?.quantity_unit), short: quantityLabel(isWeightUnit(d?.quantity_unit) ? n(t.shortage_kg)/unitInfo(d?.quantity_unit).scale : t.shortage_quantity,d?.quantity_unit), pct: isWeightUnit(d?.quantity_unit) ? `${num(t.shortage_pct)}%` : "—" }; }) };
      case "expenses": return { dated: true, cols: [{ h: "Date", k: "date" }, { h: "Deal", k: "deal" }, { h: "Category", k: "cat" }, { h: "Side", k: "side" }, { h: "Paid to", k: "payee" }, { h: "Note", k: "note" },
        { h: "Amount", k: "taxable", t: "money" }, { h: "GST", k: "tax", t: "money" }, { h: "Total", k: "total", t: "money" }],
        rows: (expenses.data ?? []).filter((e) => inRange(e.expense_date, range)).map((e) => ({ date: fmtDate(e.expense_date), deal: e.deal_no ?? "", cat: e.category_name ?? "", side: labelize(e.side),
          payee: e.payee_name ?? "", note: e.description ?? "", taxable: n(e.taxable), tax: n(e.tax), total: n(e.total) })) };
      case "expense_cat": return { dated: true, cols: [{ h: "Category", k: "name" }, { h: "Entries", k: "count", t: "num" }, { h: "Amount", k: "taxable", t: "money" }, { h: "GST", k: "tax", t: "money" }, { h: "Total", k: "total", t: "money" }],
        rows: sumBy((expenses.data ?? []).filter((e) => inRange(e.expense_date, range)), (e) => e.category_name ?? "—", { count: () => 1, taxable: (e) => n(e.taxable), tax: (e) => n(e.tax), total: (e) => n(e.total) }) };
      case "payments": return { dated: true, cols: [{ h: "Number", k: "no" }, { h: "Date", k: "date" }, { h: "Type", k: "type" }, { h: "Party", k: "party" }, { h: "Mode", k: "mode" }, { h: "Account", k: "account" },
        { h: "Received", k: "inn", t: "money" }, { h: "Paid", k: "out", t: "money" }],
        rows: (payments.data ?? []).filter((x) => x.status !== "cancelled" && inRange(x.payment_date, range)).map((x) => { const isIn = x.payment_type === "buyer_receipt" || x.payment_type === "other_receipt"; return {
          no: x.payment_no ?? "", date: fmtDate(x.payment_date), type: labelize(x.payment_type), party: x.party_name ?? "", mode: labelize(x.mode), account: x.account_name ?? "",
          inn: isIn ? n(x.amount) : 0, out: isIn ? 0 : n(x.amount) }; }) };
      case "cash": return { dated: false, cols: [{ h: "Account", k: "name" }, { h: "Type", k: "kind" }, { h: "Money in", k: "inn", t: "money" }, { h: "Money out", k: "out", t: "money" }, { h: "Balance", k: "bal", t: "money" }],
        rows: (accounts.data ?? []).filter((a) => a.kind === "cash" || a.kind === "bank" || a.kind === "financial").map((a) => ({ name: a.name ?? "", kind: labelize(a.kind), inn: n(a.total_in), out: n(a.total_out), bal: n(a.balance) })) };
      default: return { dated: true, cols: [{ h: "Deal", k: "deal" }, { h: "Date", k: "date" }, { h: "Supplier", k: "supplier" }, { h: "Buyer", k: "buyer" }, { h: "Purchase taxable", k: "pt", t: "money" }, { h: "GST on purchase", k: "ptax", t: "money" },
        { h: "Sales taxable", k: "st", t: "money" }, { h: "GST on sales", k: "stax", t: "money" }, { h: "Net GST", k: "net", t: "money" }],
        rows: ds.filter((d) => n(d.purchase_tax) || n(d.sales_tax)).map((d) => ({ deal: d.deal_no ?? "", date: fmtDate(d.deal_date), supplier: d.supplier_name ?? "", buyer: d.buyer_name ?? "",
          pt: n(d.purchase_amount), ptax: n(d.purchase_tax), st: n(d.sales_amount), stax: n(d.sales_tax), net: n(d.sales_tax) - n(d.purchase_tax) })) };
    }
  }, [key, p, deals.data, trucks.data, expenses.data, payments.data, parties.data, accounts.data]);

  const totals = cols.map((c) => (c.t && !["qty","loaded","delivered","short"].includes(c.k) ? rows.reduce((s, x) => s + Number(x[c.k] ?? 0), 0) : null));
  const fmt = (c: Col, v: string | number | undefined) => c.t === "money" ? inr(v) : c.t === "num" ? num(v) : String(v ?? "");

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Select value={key} onValueChange={(v) => void nav({ to: ".", search: { r: v }, replace: true })}>
          <SelectTrigger className="h-9 w-64" aria-label="Report"><SelectValue /></SelectTrigger>
          <SelectContent>{REPORTS.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
        </Select>
        {dated && <PeriodFilter {...p} onChange={setP} />}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={rows.length === 0} onClick={() => void exportToExcel(title, cols.map((c) => ({ header: c.h, value: (x: Row) => x[c.k] })), rows)}><Download className="h-4 w-4" />Excel</Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button>
        </div>
      </div>
      <Section title={title}>
        {rows.length === 0 ? <Empty>Nothing to show for this report{dated ? " in the selected dates" : ""}.</Empty> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow>{cols.map((c) => <TableHead key={c.k} className={c.t ? "text-right" : undefined}>{c.h}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {rows.map((x, i) => <TableRow key={i}>{cols.map((c) => <TableCell key={c.k} className={c.t ? "text-right tabular-nums whitespace-nowrap" : "whitespace-nowrap"}>{fmt(c, x[c.k])}</TableCell>)}</TableRow>)}
              <TableRow className="font-semibold">{cols.map((c, i) => <TableCell key={c.k} className={c.t ? "text-right tabular-nums" : undefined}>{i === 0 ? "Total" : totals[i] == null ? "" : fmt(c, totals[i] ?? 0)}</TableCell>)}</TableRow>
            </TableBody>
          </Table></div>
        )}
      </Section>
    </div>
  );
}
