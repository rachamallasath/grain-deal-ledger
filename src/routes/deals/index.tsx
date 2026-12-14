import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { z } from "zod";
import { AppShell } from "@/components/crm/app-shell";
import { Empty, Money, StatusBadge } from "@/components/crm/ui-bits";
import { PeriodFilter } from "@/components/crm/period-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, type DealSummary } from "@/lib/db";
import { quantityLabel } from "@/lib/measurement-units";
import { fmtDate, labelize } from "@/lib/format";
import { inRange, periodRange, type Period } from "@/lib/periods";
import { exportToExcel } from "@/lib/export";

const search = z.object({
  q: z.string().optional(), status: z.string().optional(), commodity: z.string().optional(), party: z.string().optional(),
  pay: z.string().optional(), sort: z.string().optional(),
});
export const Route = createFileRoute("/deals/")({
  validateSearch: search,
  head: () => ({ meta: [
    { title: "Deals · Grain Trade CRM" }, { name: "description", content: "All purchase and sale deals." },
    { property: "og:title", content: "Deals · Grain Trade CRM" }, { property: "og:description", content: "All purchase and sale deals." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppShell title="Deals"><Deals /></AppShell>,
});

function Deals() {
  const s = Route.useSearch();
  const nav = Route.useNavigate();
  const setS = (patch: Partial<z.infer<typeof search>>) => void nav({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const [p, setP] = useState<{ period: Period; from: string; to: string }>({ period: "all", from: "", to: "" });
  const range = periodRange(p.period, p.from, p.to);
  const deals = useQuery(q.deals());
  const commodities = useQuery(q.commodities());
  const parties = useQuery(q.parties());

  const rows = useMemo(() => {
    const term = (s.q ?? "").toLowerCase();
    let r = (deals.data ?? []).filter((d) =>
      inRange(d.deal_date, range) &&
      (!s.status || d.status === s.status) && (!s.pay || d.payment_status === s.pay) &&
      (!s.commodity || d.commodity_id === s.commodity) &&
      (!s.party || d.supplier_id === s.party || d.buyer_id === s.party) &&
      (!term || [d.deal_no, d.supplier_name, d.buyer_name, d.loading_location, d.delivery_location].some((x) => (x ?? "").toLowerCase().includes(term))));
    if (s.sort === "profit") r = [...r].sort((a, b) => n(b.net_profit) - n(a.net_profit));
    if (s.sort === "sales") r = [...r].sort((a, b) => n(b.sales_amount) - n(a.sales_amount));
    return r;
  }, [deals.data, s, range.from, range.to]);

  const exportRows = () => void exportToExcel<DealSummary>("deals", [
    { header: "Deal No", value: (d) => d.deal_no }, { header: "Date", value: (d) => fmtDate(d.deal_date) },
    { header: "Commodity", value: (d) => d.commodity_name }, { header: "Supplier", value: (d) => d.supplier_name }, { header: "Buyer", value: (d) => d.buyer_name },
    { header: "Unit", value: (d) => d.quantity_unit }, { header: "Loaded quantity", value: (d) => n(d.loaded_quantity) }, { header: "Delivered quantity", value: (d) => n(d.delivered_quantity) },
    { header: "Purchase ₹", value: (d) => n(d.purchase_amount) }, { header: "Sales ₹", value: (d) => n(d.sales_amount) },
    { header: "Profit ₹", value: (d) => n(d.net_profit) }, { header: "Final?", value: (d) => (d.is_final ? "Actual" : "Estimate") },
    { header: "Status", value: (d) => labelize(d.status) }, { header: "Payment", value: (d) => labelize(d.payment_status) },
  ], rows);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-56" placeholder="Search deal, party, location" value={s.q ?? ""} onChange={(e) => setS({ q: e.target.value || undefined })} />
        <PeriodFilter {...p} onChange={setP} />
        <Select value={s.commodity ?? "all"} onValueChange={(v) => setS({ commodity: v === "all" ? undefined : v })}>
          <SelectTrigger className="h-9 w-36" aria-label="Commodity filter"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All commodities</SelectItem>{(commodities.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={s.party ?? "all"} onValueChange={(v) => setS({ party: v === "all" ? undefined : v })}>
          <SelectTrigger className="h-9 w-44" aria-label="Party filter"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All suppliers & buyers</SelectItem>{(parties.data ?? []).filter((x) => (x.roles ?? []).some((r) => r === "supplier" || r === "buyer")).map((c) => <SelectItem key={c.id ?? ""} value={c.id ?? ""}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={s.status ?? "all"} onValueChange={(v) => setS({ status: v === "all" ? undefined : v })}>
          <SelectTrigger className="h-9 w-40" aria-label="Status filter"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem>{["draft", "confirmed", "loading", "in_transit", "partially_delivered", "delivered", "completed", "cancelled"].map((x) => <SelectItem key={x} value={x}>{labelize(x)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={s.pay ?? "all"} onValueChange={(v) => setS({ pay: v === "all" ? undefined : v })}>
          <SelectTrigger className="h-9 w-40" aria-label="Payment filter"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Any payment status</SelectItem>{["unsettled", "partially_settled", "settled"].map((x) => <SelectItem key={x} value={x}>{labelize(x)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={s.sort ?? "date"} onValueChange={(v) => setS({ sort: v === "date" ? undefined : v })}>
          <SelectTrigger className="h-9 w-36" aria-label="Sort"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="date">Newest first</SelectItem><SelectItem value="profit">Highest profit</SelectItem><SelectItem value="sales">Highest sales</SelectItem></SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={exportRows}><Download className="h-4 w-4" />Excel</Button>
      </div>
      {deals.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : rows.length === 0 ? (
        <Empty>No deals yet. <Link to="/deals/new" className="text-primary">Create your first deal</Link>.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Deal</TableHead><TableHead>Commodity</TableHead><TableHead>Supplier → Buyer</TableHead>
              <TableHead className="text-right">Loaded</TableHead><TableHead className="text-right">Delivered</TableHead>
              <TableHead className="text-right">Purchase</TableHead><TableHead className="text-right">Sales</TableHead><TableHead className="text-right">Profit</TableHead>
              <TableHead>Status</TableHead><TableHead>Payment</TableHead>
            </TableRow></TableHeader>
            <TableBody>{rows.map((d) => (
              <TableRow key={d.id ?? ""}>
                <TableCell><Link to="/deals/$dealId" params={{ dealId: d.id ?? "" }} className="font-medium text-primary">{d.deal_no}</Link><div className="text-xs text-muted-foreground">{fmtDate(d.deal_date)}</div></TableCell>
                <TableCell>{d.commodity_name}</TableCell>
                <TableCell className="text-sm">{d.supplier_name}<div className="text-xs text-muted-foreground">→ {d.buyer_name}</div></TableCell>
                <TableCell className="text-right tabular-nums">{quantityLabel(d.loaded_quantity, d.quantity_unit)}</TableCell>
                <TableCell className="text-right tabular-nums">{quantityLabel(d.delivered_quantity, d.quantity_unit)}</TableCell>
                <TableCell className="text-right"><Money v={d.purchase_amount} /></TableCell>
                <TableCell className="text-right"><Money v={d.sales_amount} /></TableCell>
                <TableCell className="text-right">
                  {n(d.delivered_quantity) > 0 ? <Money v={d.net_profit} signed /> : <span className="text-muted-foreground"><Money v={d.estimated_profit} /></span>}
                  <div className="text-[10px] text-muted-foreground">{d.is_final ? "Actual" : "Estimate"}</div>
                </TableCell>
                <TableCell><StatusBadge s={d.status} /></TableCell><TableCell><StatusBadge s={d.payment_status} /></TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
