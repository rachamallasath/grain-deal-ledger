import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Printer } from "lucide-react";
import { AppShell } from "@/components/crm/app-shell";
import { SettlementsList } from "@/components/crm/settlement-form";
import { AdjustmentsList } from "@/components/crm/adjustment-form";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { LedgerTable } from "@/components/crm/ledger-table";
import { PartyFormDialog } from "@/components/crm/party-form";
import { PaymentDialog, type PaymentPreset } from "@/components/crm/payment-form";
import { Empty, Field, Section, StatCard, StatusBadge } from "@/components/crm/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q, n, outstandingLabel } from "@/lib/db";
import { fmtDate, inr, labelize } from "@/lib/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/parties/$partyId")({
  head: () => pageHead("Party", "Party details, outstanding balance, deals and ledger."),
  component: () => <AppShell title="Party"><PartyBody /></AppShell>,
});

function PartyBody() {
  const { partyId } = Route.useParams();
  const qc = useQueryClient();
  const party = useQuery(q.party(partyId));
  const balances = useQuery(q.parties());
  const ledger = useQuery(q.partyLedger(partyId));
  const deals = useQuery(q.deals());
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [preset, setPreset] = useState<PaymentPreset>({});

  if (party.isLoading) return <p className="text-sm text-muted-foreground">Loading party…</p>;
  const p = party.data;
  if (!p) return <Empty>This party could not be found. <Link to="/parties" className="text-primary">Back to Master Accounts</Link></Empty>;
  const roles = p.party_roles.map((r) => r.role);
  const b = (balances.data ?? []).find((x) => x.id === partyId);
  const bal = n(b?.balance);
  const o = outstandingLabel(bal);
  const myDeals = (deals.data ?? []).filter((d) => d.supplier_id === partyId || d.buyer_id === partyId);
  const payType = bal > 0 ? "buyer_receipt" : roles.includes("supplier") ? "supplier_payment" : roles.includes("transporter") ? "transporter_payment" : roles.includes("buyer") ? "buyer_receipt" : "other_payment";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-semibold">{p.name}</h2>{roles.map((r) => <Badge key={r} variant="secondary">{labelize(r)}</Badge>)}{!p.active && <Badge variant="outline">Inactive</Badge>}</div>
          <p className="mt-1 text-sm text-muted-foreground">{[p.city, p.state].filter(Boolean).join(", ") || "No address on file"}</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button size="sm" onClick={() => { setPreset({ type: payType, partyId }); setPayOpen(true); }}>Record payment</Button>
          <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit</Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={`Outstanding (${o.text})`} value={inr(Math.abs(bal))} tone={o.tone} />
        <StatCard label="Purchases from them" value={inr(b?.total_purchases)} />
        <StatCard label="Sales to them" value={inr(b?.total_sales)} />
        <StatCard label="Paid / Received" value={`${inr(b?.total_payments)} / ${inr(b?.total_receipts)}`} />
      </div>
      <Section title="Details">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Field label="Contact person">{p.contact_person ?? "—"}</Field><Field label="Mobile">{p.mobile ?? "—"}{p.alt_mobile ? ` / ${p.alt_mobile}` : ""}</Field>
          <Field label="GSTIN">{p.gstin ?? "—"}</Field><Field label="PAN">{p.pan ?? "—"}</Field>
          <Field label="Address">{p.address ?? "—"}</Field><Field label="Bank details">{p.bank_details ?? "—"}</Field>
          <Field label="Opening balance">{inr(p.opening_balance)} {p.opening_balance_type === "dr" ? "Dr" : "Cr"}</Field><Field label="Notes">{p.notes ?? "—"}</Field>
        </div>
      </Section>
      <Section title="Deals">
        {myDeals.length === 0 ? <Empty>No deals with this party yet.</Empty> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Deal</TableHead><TableHead>Role</TableHead><TableHead>Commodity</TableHead><TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Balance due</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{myDeals.map((d) => { const sup = d.supplier_id === partyId; return (
              <TableRow key={d.id}>
                <TableCell><Link to="/deals/$dealId" params={{ dealId: d.id ?? "" }} className="font-medium text-primary">{d.deal_no}</Link><div className="text-xs text-muted-foreground">{fmtDate(d.deal_date)}</div></TableCell>
                <TableCell>{sup ? "Supplier" : "Buyer"}</TableCell><TableCell>{d.commodity_name}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(sup ? d.purchase_total : d.sales_total)}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(sup ? d.supplier_balance : d.buyer_balance)}</TableCell>
                <TableCell><StatusBadge s={d.status} /></TableCell>
              </TableRow>
            ); })}</TableBody>
          </Table></div>
        )}
      </Section>
      <AdjustmentsList partyId={partyId} />
      <SettlementsList partyId={partyId} />
      <Section title="Ledger" actions={<Button asChild size="sm" variant="outline"><Link to="/ledgers" search={{ party: partyId }}>Open with date filter</Link></Button>}>
        <LedgerTable rows={ledger.data ?? []} opening={0} running showDeal />
      </Section>
      <div className="no-print"><DocumentsPanel link={{ party_id: partyId }} /></div>
      <PartyFormDialog open={editOpen} onOpenChange={setEditOpen} party={p} roles={roles} onSaved={() => void qc.invalidateQueries()} />
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} preset={preset} />
    </div>
  );
}
