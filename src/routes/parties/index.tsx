import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import { AppShell } from "@/components/crm/app-shell";
import { PartyFormDialog } from "@/components/crm/party-form";
import { Empty, StatCard } from "@/components/crm/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, outstandingLabel } from "@/lib/db";
import { exportToExcel } from "@/lib/export";
import { inr, labelize } from "@/lib/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/parties/")({
  head: () => pageHead("Master Accounts", "Suppliers, buyers and transporters with outstanding balances."),
  component: () => <AppShell title="Master Accounts"><PartiesBody /></AppShell>,
});

function PartiesBody() {
  const qc = useQueryClient();
  const parties = useQuery(q.parties());
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("all");
  const [text, setText] = useState("");
  const rows = useMemo(() => {
    const t = text.trim().toLowerCase();
    return (parties.data ?? []).filter((x) => (role === "all" || (x.roles ?? []).includes(role))
      && (!t || `${x.name} ${x.city ?? ""} ${x.mobile ?? ""} ${x.gstin ?? ""}`.toLowerCase().includes(t)));
  }, [parties.data, role, text]);
  const receivable = rows.reduce((s, x) => s + Math.max(n(x.balance), 0), 0);
  const payable = rows.reduce((s, x) => s + Math.max(-n(x.balance), 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Parties" value={rows.length} />
        <StatCard label="Total receivable" value={inr(receivable)} tone="good" />
        <StatCard label="Total payable" value={inr(payable)} tone="bad" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-56" placeholder="Search name, city, mobile, GSTIN" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search parties" />
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="h-9 w-44" aria-label="Party type"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="supplier">Suppliers</SelectItem><SelectItem value="buyer">Buyers</SelectItem>
            <SelectItem value="transporter">Transporters</SelectItem><SelectItem value="other">Others</SelectItem></SelectContent>
        </Select>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void exportToExcel("parties", [
            { header: "Name", value: (x) => x.name }, { header: "Types", value: (x) => (x.roles ?? []).join(", ") }, { header: "City", value: (x) => x.city },
            { header: "Mobile", value: (x) => x.mobile }, { header: "GSTIN", value: (x) => x.gstin }, { header: "Balance (+receivable / -payable)", value: (x) => n(x.balance) },
          ], rows)}><Download className="h-4 w-4" />Excel</Button>
          <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add party</Button>
        </div>
      </div>
      {rows.length === 0 ? <Empty>No parties yet. Add your suppliers, buyers and transporters.</Empty> : (
        <div className="overflow-x-auto rounded-lg border bg-card"><Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>City</TableHead><TableHead>Mobile</TableHead>
            <TableHead className="text-right">Outstanding</TableHead></TableRow></TableHeader>
          <TableBody>{rows.map((x) => { const b = n(x.balance); const o = outstandingLabel(b); return (
            <TableRow key={x.id}>
              <TableCell><Link to="/parties/$partyId" params={{ partyId: x.id ?? "" }} className="font-medium text-primary">{x.name}</Link></TableCell>
              <TableCell><div className="flex flex-wrap gap-1">{(x.roles ?? []).map((r) => <Badge key={r} variant="secondary">{labelize(r)}</Badge>)}</div></TableCell>
              <TableCell>{x.city ?? "—"}</TableCell><TableCell>{x.mobile ?? "—"}</TableCell>
              <TableCell className={`text-right tabular-nums ${o.tone === "good" ? "text-success" : o.tone === "bad" ? "text-loss" : ""}`}>{inr(Math.abs(b))} <span className="text-xs">{o.text}</span></TableCell>
            </TableRow>
          ); })}</TableBody>
        </Table></div>
      )}
      <PartyFormDialog open={open} onOpenChange={setOpen} onSaved={() => void qc.invalidateQueries()} />
    </div>
  );
}
