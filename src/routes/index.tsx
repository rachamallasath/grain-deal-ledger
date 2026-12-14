import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/crm/app-shell";
import { Empty, Money, Section, StatCard, StatusBadge } from "@/components/crm/ui-bits";
import { PeriodFilter } from "@/components/crm/period-filter";
import { q, n } from "@/lib/db";
import { quantityLabel } from "@/lib/measurement-units";
import { fmtDate, inr, labelize } from "@/lib/format";
import { inRange, periodRange, type Period } from "@/lib/periods";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Dashboard · Grain Trade CRM" }, { name: "description", content: "Business overview of deals, profit and outstanding balances." },
    { property: "og:title", content: "Dashboard · Grain Trade CRM" }, { property: "og:description", content: "Business overview of deals, profit and outstanding balances." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell title="Dashboard"><Dashboard /></AppShell>,
});

function Dashboard() {
  const [f, setF] = useState<{ period: Period; from: string; to: string }>({ period: "fy", from: "", to: "" });
  const range = periodRange(f.period, f.from, f.to);
  const deals = useQuery(q.deals());
  const parties = useQuery(q.parties());
  const payments = useQuery(q.payments());
  const cash = useQuery(q.accountBalances());
  const trucks = useQuery(q.allTrucks());

  const d = useMemo(() => (deals.data ?? []).filter((x) => x.status !== "cancelled" && inRange(x.deal_date, range)), [deals.data, range.from, range.to]);
  const sum = (k: (x: (typeof d)[number]) => number) => d.reduce((a, x) => a + k(x), 0);
  const realized = d.filter((x) => x.is_final);
  const pb = parties.data ?? [];
  const receivables = pb.filter((p) => n(p.balance) > 0).reduce((a, p) => a + n(p.balance), 0);
  const payables = pb.filter((p) => n(p.balance) < 0).reduce((a, p) => a - n(p.balance), 0);

  const monthly = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of d) { const k = (x.deal_date ?? "").slice(0, 7); m.set(k, (m.get(k) ?? 0) + n(x.net_profit)); }
    return [...m.entries()].sort().map(([k, v]) => ({ month: `${k.slice(5)}-${k.slice(0, 4)}`, profit: Math.round(v) }));
  }, [d]);
  const byCommodity = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; qty: number; sales: number; profit: number; deals: number }>();
    for (const x of d) {
      const k = `${x.commodity_name ?? "—"}|${x.quantity_unit ?? "quintal"}`; const e = m.get(k) ?? { name: x.commodity_name ?? "—", unit: x.quantity_unit ?? "quintal", qty: 0, sales: 0, profit: 0, deals: 0 };
      e.qty += n(x.delivered_quantity); e.sales += n(x.sales_amount); e.profit += n(x.net_profit); e.deals += 1; m.set(k, e);
    }
    return [...m.entries()];
  }, [d]);

  const quantitySummary = (side: "loaded" | "delivered") => {
    const totals = new Map<string, number>();
    for (const x of d) { const unit = x.quantity_unit ?? "quintal"; totals.set(unit, (totals.get(unit) ?? 0) + n(side === "loaded" ? x.loaded_quantity : x.delivered_quantity)); }
    return [...totals].map(([unit, value]) => quantityLabel(value, unit)).join(" · ") || "0";
  };

  const supplierPending = (deals.data ?? []).filter((x) => n(x.supplier_balance) > 0 && x.status !== "cancelled");
  const buyerPending = (deals.data ?? []).filter((x) => n(x.buyer_balance) > 0 && x.status !== "cancelled");
  const transportPending = (deals.data ?? []).filter((x) => n(x.transport_balance) > 0 && x.status !== "cancelled");

  const transportersByDeal = new Map<string, string[]>();
  for (const t of trucks.data ?? []) {
    if (!t.deal_id || t.status === "cancelled" || n(t.freight_amount) - n(t.freight_paid) <= 0.005) continue;
    const names = transportersByDeal.get(t.deal_id) ?? [];
    const name = t.transporter_name ?? "Transporter not set";
    if (!names.includes(name)) names.push(name);
    transportersByDeal.set(t.deal_id, names);
  }

  if (deals.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">All figures come from recorded deals, trucks, expenses and payments.</p>
        <PeriodFilter {...f} onChange={setF} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total Deals" value={d.length} />
        <StatCard label="Purchase Value" value={inr(sum((x) => n(x.purchase_amount)))} />
        <StatCard label="Sales Value" value={inr(sum((x) => n(x.sales_amount)))} />
        <StatCard label="Accrued Deal Profit" value={inr(sum((x) => n(x.net_profit)))} tone={sum((x) => n(x.net_profit)) >= 0 ? "good" : "bad"} hint="All active deals, on quantities recorded so far" />
        <StatCard label="Qty Purchased" value={quantitySummary("loaded")} hint="Quantities grouped by measuring unit" />
        <StatCard label="Qty Sold" value={quantitySummary("delivered")} hint="Quantities grouped by measuring unit" />
        <StatCard label="Realized Profit" value={inr(realized.reduce((a, x) => a + n(x.net_profit), 0))} tone="good" hint={`${realized.length} fully delivered deals`} />
        <StatCard label="Cash & Bank" value={inr((cash.data ?? []).reduce((a, x) => a + n(x.balance), 0))} />
        <StatCard label="Total Receivables" value={inr(receivables)} tone="good" hint="All parties, today" />
        <StatCard label="Total Payables" value={inr(payables)} tone="bad" hint="All parties, today" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Monthly Profit">
          {monthly.length === 0 ? <Empty>No deals in this period.</Empty> : (
            <div className="h-56"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} width={70} />
                <Tooltip formatter={(v) => inr(Number(v))} /><Bar dataKey="profit" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} /></BarChart>
            </ResponsiveContainer></div>
          )}
        </Section>
        <Section title="Commodity-wise Performance">
          {byCommodity.length === 0 ? <Empty>No deals in this period.</Empty> : (
            <Table><TableHeader><TableRow><TableHead>Commodity</TableHead><TableHead className="text-right">Deals</TableHead><TableHead className="text-right">Sold</TableHead><TableHead className="text-right">Sales</TableHead><TableHead className="text-right">Profit</TableHead></TableRow></TableHeader>
              <TableBody>{byCommodity.map(([k, v]) => (
                <TableRow key={k}><TableCell>{v.name}</TableCell><TableCell className="text-right">{v.deals}</TableCell><TableCell className="text-right">{quantityLabel(v.qty,v.unit)}</TableCell><TableCell className="text-right"><Money v={v.sales} /></TableCell><TableCell className="text-right"><Money v={v.profit} signed /></TableCell></TableRow>
              ))}</TableBody></Table>
          )}
        </Section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DealList title="Recent Deals" rows={d.slice(0, 6)} />
        <DealList title="Deals In Transit / Awaiting Delivery" rows={d.filter((x) => ["loading", "in_transit", "partially_delivered", "confirmed"].includes(x.status ?? "")).slice(0, 8)} />
        <PendingList title="Supplier Payments Pending" rows={supplierPending.map((x) => ({ id: x.id ?? "", no: x.deal_no, party: x.supplier_name, amt: n(x.supplier_balance) }))} tone="bad" />
        <PendingList title="Buyer Payments Pending" rows={buyerPending.map((x) => ({ id: x.id ?? "", no: x.deal_no, party: x.buyer_name, amt: n(x.buyer_balance) }))} tone="good" />
        <PendingList title="Transporter Payments Pending" rows={transportPending.map((x) => ({ id: x.id ?? "", no: x.deal_no, party: (transportersByDeal.get(x.id ?? "") ?? []).join(", ") || "Transporter not set", amt: n(x.transport_balance) }))} tone="bad" />
        <Section title="Recent Payments" actions={<Link to="/payments" className="text-xs text-primary">View all</Link>}>
          {(payments.data ?? []).length === 0 ? <Empty>No payments recorded yet.</Empty> : (
            <Table><TableBody>{(payments.data ?? []).slice(0, 6).map((p) => {
              const incoming = p.payment_type === "buyer_receipt" || p.payment_type === "other_receipt";
              return (<TableRow key={p.id ?? ""}><TableCell>{fmtDate(p.payment_date)}</TableCell><TableCell>{p.party_name}<div className="text-xs text-muted-foreground">{labelize(p.payment_type)}{p.status === "cancelled" ? " · cancelled" : ""}</div></TableCell>
                <TableCell className={`text-right tabular-nums ${incoming ? "text-success" : "text-loss"}`}>{incoming ? "+" : "−"}{inr(p.amount)}</TableCell></TableRow>);
            })}</TableBody></Table>
          )}
        </Section>
      </div>
    </div>
  );
}

function DealList({ title, rows }: { title: string; rows: { id: string | null; deal_no: string | null; deal_date: string | null; supplier_name: string | null; buyer_name: string | null; status: string | null; net_profit: number | null }[] }) {
  return (
    <Section title={title}>
      {rows.length === 0 ? <Empty>Nothing here right now.</Empty> : (
        <Table><TableBody>{rows.map((x) => (
          <TableRow key={x.id ?? ""}>
            <TableCell><Link to="/deals/$dealId" params={{ dealId: x.id ?? "" }} className="font-medium text-primary">{x.deal_no}</Link><div className="text-xs text-muted-foreground">{fmtDate(x.deal_date)}</div></TableCell>
            <TableCell className="text-xs">{x.supplier_name} → {x.buyer_name}</TableCell>
            <TableCell><StatusBadge s={x.status} /></TableCell>
            <TableCell className="text-right"><Money v={x.net_profit} signed /></TableCell>
          </TableRow>
        ))}</TableBody></Table>
      )}
    </Section>
  );
}
function PendingList({ title, rows, tone }: { title: string; rows: { id: string; no: string | null; party: string | null; amt: number }[]; tone: "good" | "bad" }) {
  return (
    <Section title={title}>
      {rows.length === 0 ? <Empty>All clear.</Empty> : (
        <Table><TableBody>{rows.slice(0, 6).map((r) => (
          <TableRow key={r.id}><TableCell><Link to="/deals/$dealId" params={{ dealId: r.id }} className="text-primary">{r.no}</Link></TableCell><TableCell>{r.party}</TableCell>
            <TableCell className={`text-right tabular-nums ${tone === "good" ? "text-success" : "text-loss"}`}>{inr(r.amt)}</TableCell></TableRow>
        ))}</TableBody></Table>
      )}
    </Section>
  );
}
