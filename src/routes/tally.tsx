import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Info, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/crm/app-shell";
import { Empty, Section, StatCard, StatusBadge } from "@/components/crm/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/use-auth";
import { q } from "@/lib/db";
import { fmtDate, labelize } from "@/lib/format";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/tally")({
  head: () => pageHead("Tally Integration", "Ledger mappings, voucher references and synchronization history for a future Tally connector."),
  component: () => <AppShell title="Tally Integration"><TallyBody /></AppShell>,
});

type Mapping = Database["public"]["Tables"]["tally_ledger_map"]["Row"];

function defaultGroup(kind: string): string {
  return ({ cash: "Cash-in-hand", bank: "Bank Accounts", financial: "Bank Accounts", purchase: "Purchase Accounts", sales: "Sales Accounts",
    expense: "Direct Expenses", freight: "Direct Expenses", payable: "Sundry Creditors", receivable: "Sundry Debtors", tax: "Duties & Taxes", equity: "Capital Account" } as Record<string, string>)[kind] ?? "";
}

function MappingRow({ entity, entityId, name, subtitle, group, mapping }: {
  entity: "account" | "party"; entityId: string; name: string; subtitle: string; group: string; mapping: Mapping | null;
}) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const [ledgerName, setLedgerName] = useState(mapping?.tally_ledger_name ?? name);
  const [ledgerGroup, setLedgerGroup] = useState(mapping?.tally_group ?? group);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLedgerName(mapping?.tally_ledger_name ?? name);
    setLedgerGroup(mapping?.tally_group ?? group);
  }, [mapping, name, group]);

  const dirty = !mapping || ledgerName !== mapping.tally_ledger_name || ledgerGroup !== (mapping.tally_group ?? "");

  async function save() {
    if (!ledgerName.trim()) { toast.error("Enter the Tally ledger name"); return; }
    setBusy(true);
    const fields = { tally_ledger_name: ledgerName.trim(), tally_group: ledgerGroup.trim() || null, updated_by: session?.user.id ?? null, updated_at: new Date().toISOString() };
    const result = mapping
      ? await supabase.from("tally_ledger_map").update(fields).eq("id", mapping.id)
      : entity === "account"
        ? await supabase.from("tally_ledger_map").insert({ ...fields, account_id: entityId, party_id: null })
        : await supabase.from("tally_ledger_map").insert({ ...fields, party_id: entityId, account_id: null });
    setBusy(false);
    if (result.error) { toast.error(result.error.message); return; }
    toast.success(`${name} mapping saved`);
    await qc.invalidateQueries({ queryKey: ["tally-map"] });
  }

  async function clear() {
    if (!mapping) return;
    setBusy(true);
    const { error } = await supabase.from("tally_ledger_map").delete().eq("id", mapping.id);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${name} mapping removed`);
    await qc.invalidateQueries({ queryKey: ["tally-map"] });
  }

  return (
    <TableRow>
      <TableCell><div className="font-medium">{name}</div><div className="text-xs text-muted-foreground">{subtitle}</div></TableCell>
      <TableCell><Input className="h-8 min-w-48" aria-label={`Tally ledger name for ${name}`} value={ledgerName} onChange={(e) => setLedgerName(e.target.value)} /></TableCell>
      <TableCell><Input className="h-8 min-w-44" aria-label={`Tally group for ${name}`} placeholder="Optional Tally group" value={ledgerGroup} onChange={(e) => setLedgerGroup(e.target.value)} /></TableCell>
      <TableCell><Badge variant={mapping ? "secondary" : "outline"}>{mapping ? "Mapped" : "Not mapped"}</Badge></TableCell>
      <TableCell><div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" disabled={busy || !dirty} onClick={() => void save()}><Save className="h-4 w-4" />Save</Button>
        {mapping && <Button size="icon" variant="ghost" aria-label={`Remove mapping for ${name}`} disabled={busy} onClick={() => void clear()}><Trash2 className="h-4 w-4" /></Button>}
      </div></TableCell>
    </TableRow>
  );
}

function TallyBody() {
  const accounts = useQuery(q.accounts());
  const parties = useQuery(q.parties());
  const mappings = useQuery(q.tallyMap());
  const queue = useQuery(q.tallyQueue());
  const runs = useQuery(q.tallyRuns());
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState("all");
  const [status, setStatus] = useState("all");
  const [voucherSearch, setVoucherSearch] = useState("");

  const rows = queue.data ?? [];
  const pending = rows.filter((r) => r.sync_status === "pending" || r.sync_status === "not_synced").length;
  const failed = rows.filter((r) => r.sync_status === "failed").length;
  const synced = rows.filter((r) => r.sync_status === "synced").length;
  const vouchers = useMemo(() => {
    const text = voucherSearch.trim().toLowerCase();
    return rows.filter((r) => {
      const statusMatch = status === "all" || (status === "pending" ? r.sync_status === "pending" || r.sync_status === "not_synced" : r.sync_status === status);
      const textMatch = !text || `${r.entry_no ?? ""} ${r.deal_no ?? ""} ${r.description ?? ""} ${r.tally_voucher_no ?? ""}`.toLowerCase().includes(text);
      return statusMatch && textMatch;
    });
  }, [rows, status, voucherSearch]);

  const text = search.trim().toLowerCase();
  const accountRows = (accounts.data ?? []).filter((a) => !text || `${a.name} ${a.code ?? ""}`.toLowerCase().includes(text));
  const partyRows = (parties.data ?? []).filter((p) => !text || (p.name ?? "").toLowerCase().includes(text));
  const mappedAccounts = new Set((mappings.data ?? []).map((m) => m.account_id).filter(Boolean)).size;
  const mappedParties = new Set((mappings.data ?? []).map((m) => m.party_id).filter(Boolean)).size;

  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p><span className="font-medium">Connector not configured.</span> This screen stores ledger mappings and displays voucher status and history. Nothing is sent to Tally; live synchronization requires a real connector.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Vouchers needing sync" value={pending} />
        <StatCard label="Failed" value={failed} tone={failed ? "bad" : "neutral"} />
        <StatCard label="Synced" value={synced} tone="good" />
        <StatCard label="Ledger mappings" value={mappedAccounts + mappedParties} hint={`${mappedAccounts} accounts · ${mappedParties} parties`} />
      </div>

      <Section title="Ledger mapping">
        <div className="mb-3 flex flex-wrap gap-2">
          <Input className="w-72" placeholder="Search accounts or parties" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search ledger mappings" />
          <Select value={entity} onValueChange={setEntity}>
            <SelectTrigger className="w-44" aria-label="Mapping type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Accounts and parties</SelectItem><SelectItem value="account">Accounts</SelectItem><SelectItem value="party">Parties</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>CRM ledger</TableHead><TableHead>Tally ledger name</TableHead><TableHead>Tally group</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {entity !== "party" && accountRows.map((a) => <MappingRow key={`a-${a.id}`} entity="account" name={a.name} subtitle={`${labelize(a.kind)}${a.code ? ` · ${a.code}` : ""}`} group={defaultGroup(a.kind)} entityId={a.id} mapping={(mappings.data ?? []).find((m) => m.account_id === a.id) ?? null} />)}
            {entity !== "account" && partyRows.map((p) => <MappingRow key={`p-${p.id ?? ""}`} entity="party" name={p.name ?? "Unnamed party"} subtitle="Party ledger" group="" entityId={p.id ?? ""} mapping={(mappings.data ?? []).find((m) => m.party_id === p.id) ?? null} />)}
          </TableBody>
        </Table></div>
        {accountRows.length + partyRows.length === 0 && <Empty>No accounts or parties match this search.</Empty>}
      </Section>

      <Section title="Voucher synchronization status">
        <div className="mb-3 flex flex-wrap gap-2">
          <Input className="w-72" placeholder="Search entry, deal or voucher" value={voucherSearch} onChange={(e) => setVoucherSearch(e.target.value)} aria-label="Search vouchers" />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-48" aria-label="Voucher status"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All transactions</SelectItem><SelectItem value="pending">Pending / not synced</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="synced">Synced</SelectItem><SelectItem value="skipped">Skipped</SelectItem></SelectContent>
          </Select>
        </div>
        {vouchers.length === 0 ? <Empty>No vouchers match this view. A real connector will record attempts and references here.</Empty> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>CRM entry</TableHead><TableHead>Source / deal</TableHead><TableHead>Voucher type</TableHead><TableHead>Status</TableHead><TableHead>Tally reference</TableHead><TableHead>Last attempt</TableHead></TableRow></TableHeader>
            <TableBody>{vouchers.map((v) => (
              <TableRow key={v.crm_txn_id ?? v.entry_no ?? ""}>
                <TableCell><div className="font-medium whitespace-nowrap">{v.entry_no}</div><div className="text-xs text-muted-foreground">{fmtDate(v.entry_date)}{v.is_reversal ? " · Reversal" : ""}</div></TableCell>
                <TableCell><div>{labelize(v.source_type)}</div>{v.deal_id && <Link to="/deals/$dealId" params={{ dealId: v.deal_id }} search={{ tab: "ledger" }} className="text-xs text-primary">{v.deal_no}</Link>}<div className="max-w-64 truncate text-xs text-muted-foreground">{v.description}</div></TableCell>
                <TableCell>{v.voucher_type}</TableCell><TableCell><StatusBadge s={v.sync_status} /></TableCell>
                <TableCell><div>{v.tally_voucher_no ?? "—"}</div>{v.tally_master_id && <div className="text-xs text-muted-foreground">ID {v.tally_master_id}</div>}{v.last_error && <div className="max-w-64 text-xs text-loss">{v.last_error}</div>}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{v.last_attempt_at ? fmtDate(v.last_attempt_at) : "Not attempted"}{v.synced_at && <div>Synced {fmtDate(v.synced_at)}</div>}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table></div>
        )}
      </Section>

      <Section title="Synchronization history">
        {(runs.data ?? []).length === 0 ? <Empty>No synchronization runs have been recorded. This is expected until a real Tally connector is configured.</Empty> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Finished</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Sent</TableHead><TableHead className="text-right">Failed</TableHead><TableHead>Message</TableHead></TableRow></TableHeader>
            <TableBody>{(runs.data ?? []).map((r) => <TableRow key={r.id}><TableCell>{fmtDate(r.started_at)}</TableCell><TableCell>{fmtDate(r.finished_at)}</TableCell><TableCell><StatusBadge s={r.status} /></TableCell><TableCell className="text-right">{r.vouchers_sent}</TableCell><TableCell className="text-right">{r.vouchers_failed}</TableCell><TableCell>{r.message ?? "—"}</TableCell></TableRow>)}</TableBody>
          </Table></div>
        )}
      </Section>
    </div>
  );
}
