import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { Download, Plus, Printer } from "lucide-react";
import { SettlementsList } from "@/components/crm/settlement-form";
import { AdjustmentDialog, AdjustmentsList } from "@/components/crm/adjustment-form";
import { AppShell } from "@/components/crm/app-shell";
import { LedgerTable, runningBalances } from "@/components/crm/ledger-table";
import { PartySelect } from "@/components/crm/party-select";
import { PeriodFilter } from "@/components/crm/period-filter";
import { Empty, Section } from "@/components/crm/ui-bits";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { q, n } from "@/lib/db";
import { exportToExcel } from "@/lib/export";
import { fmtDate, inr } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { inRange, periodRange, type Period } from "@/lib/periods";

export const Route = createFileRoute("/ledgers")({
  validateSearch: z.object({ party: z.string().optional(), view: z.string().optional(), account: z.string().optional() }),
  head: () => pageHead("Ledgers", "Party-wise ledgers and cash/bank book with running balances."),
  component: () => <AppShell title="Ledgers"><LedgersBody /></AppShell>,
});

function LedgersBody() {
  const { party, view, account } = Route.useSearch();
  const nav = Route.useNavigate();
  const [p, setP] = useState<{ period: Period; from: string; to: string }>({ period: "all", from: "", to: "" });
  const [adjOpen, setAdjOpen] = useState(false);
  const range = periodRange(p.period, p.from, p.to);
  const parties = useQuery(q.parties());
  const ledger = useQuery({ ...q.partyLedger(party ?? ""), enabled: !!party });
  const accounts = useQuery(q.accountBalances());
  const txns = useQuery(q.accountTxns());

  const partyName = (parties.data ?? []).find((x) => x.id === party)?.name ?? "";
  const { rows, opening } = useMemo(() => {
    const all = ledger.data ?? [];
    const before = range.from ? all.filter((r) => (r.entry_date ?? "") < (range.from ?? "")) : [];
    return { rows: all.filter((r) => inRange(r.entry_date, range)), opening: before.reduce((s, r) => s + n(r.debit) - n(r.credit), 0) };
  }, [ledger.data, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const money = (accounts.data ?? []).filter((a) => a.kind === "cash" || a.kind === "bank" || a.kind === "financial");
  const acc = account ?? money[0]?.id ?? "";
  const book = useMemo(() => {
    const all = (txns.data ?? []).filter((t) => t.account_id === acc);
    const before = range.from ? all.filter((t) => (t.txn_date ?? "") < (range.from ?? "")) : [];
    const open = before.reduce((s, t) => s + n(t.inflow) - n(t.outflow), 0);
    const list = all.filter((t) => inRange(t.txn_date, range));
    const bals = runningBalances(list.map((t) => ({ debit: t.inflow, credit: t.outflow })), open);
    return { open, list, bals };
  }, [txns.data, acc, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Tabs value={view === "cash" ? "cash" : "party"} onValueChange={(v) => void nav({ to: ".", search: (prev) => ({ ...prev, view: v }), replace: true })}>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <TabsList><TabsTrigger value="party">Party ledger</TabsTrigger><TabsTrigger value="cash">Cash &amp; bank book</TabsTrigger></TabsList>
        <PeriodFilter {...p} onChange={setP} />
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAdjOpen(true)}><Plus className="h-4 w-4" />Other adjustment</Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button>
      </div>

      <TabsContent value="party" className="space-y-3">
        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="w-72"><PartySelect value={party ?? null} onChange={(id) => void nav({ to: ".", search: (prev) => ({ ...prev, party: id ?? undefined }), replace: true })} placeholder="Choose a party" /></div>
          {party && <Button size="sm" variant="outline" onClick={() => {
            const bals = runningBalances(rows, opening);
            void exportToExcel(`ledger-${partyName}`, [
              { header: "Date", value: (r: (typeof rows)[number]) => fmtDate(r.entry_date) }, { header: "Entry", value: (r) => r.entry_no }, { header: "Deal", value: (r) => r.deal_no },
              { header: "Particulars", value: (r) => r.description }, { header: "Debit", value: (r) => n(r.debit) }, { header: "Credit", value: (r) => n(r.credit) },
              { header: "Balance", value: (r) => bals[rows.indexOf(r)] ?? 0 },
            ], rows);
          }}><Download className="h-4 w-4" />Excel</Button>}
        </div>
        {!party ? <Empty>Choose a party to see its ledger and adjustments.</Empty> : (
          <>
            <Section title={`Ledger — ${partyName}`}>
              <LedgerTable rows={rows} opening={opening} running showDeal />
              <p className="mt-2 text-xs text-muted-foreground">Dr balance means the party owes you; Cr balance means you owe the party.</p>
            </Section>
            <AdjustmentsList partyId={party} />
            <SettlementsList partyId={party} />
          </>
        )}
      </TabsContent>

      <TabsContent value="cash" className="space-y-3">
        <div className="no-print flex flex-wrap items-center gap-2">
          <Select value={acc} onValueChange={(v) => void nav({ to: ".", search: (prev) => ({ ...prev, account: v }), replace: true })}>
            <SelectTrigger className="h-9 w-64" aria-label="Account"><SelectValue placeholder="Choose account" /></SelectTrigger>
            <SelectContent>{money.map((a) => <SelectItem key={a.id ?? ""} value={a.id ?? ""}>{a.name} · {inr(a.balance)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Section title={`${money.find((a) => a.id === acc)?.name ?? "Account"} book`}>
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Entry</TableHead><TableHead>Particulars</TableHead>
              <TableHead className="text-right">Money in</TableHead><TableHead className="text-right">Money out</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell colSpan={5} className="text-muted-foreground">Opening balance</TableCell><TableCell className="text-right tabular-nums">{inr(book.open)}</TableCell></TableRow>
              {book.list.map((t, i) => (
                <TableRow key={t.id ?? i}><TableCell className="whitespace-nowrap">{fmtDate(t.txn_date)}</TableCell><TableCell className="text-xs">{t.entry_no}</TableCell><TableCell>{t.description}</TableCell>
                  <TableCell className="text-right tabular-nums text-success">{n(t.inflow) ? inr(t.inflow) : ""}</TableCell><TableCell className="text-right tabular-nums text-loss">{n(t.outflow) ? inr(t.outflow) : ""}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(book.bals[i] ?? 0)}</TableCell></TableRow>
              ))}
              <TableRow className="font-semibold"><TableCell colSpan={5}>Closing balance</TableCell><TableCell className="text-right tabular-nums">{inr(book.bals[book.bals.length - 1] ?? book.open)}</TableCell></TableRow>
            </TableBody>
          </Table></div>
        </Section>
      </TabsContent>
      <AdjustmentDialog open={adjOpen} onOpenChange={setAdjOpen} preset={party ? { partyId: party } : {}} />
    </Tabs>
  );
}
