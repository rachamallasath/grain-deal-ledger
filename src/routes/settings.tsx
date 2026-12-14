import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/crm/app-shell";
import { Section } from "@/components/crm/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/use-auth";
import { q } from "@/lib/db";
import { fmtDate, inr, labelize } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { PARAMETER_UNITS } from "@/lib/measurement-units";
import { QuantityUnitSelect } from "@/components/crm/quantity-unit-select";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings", "Cash and bank accounts, commodities, expense categories and users."),
  component: () => <AppShell title="Settings"><SettingsBody /></AppShell>,
});

function SettingsBody() {
  const qc = useQueryClient();
  const { isAdmin, session } = useAuth();
  const accounts = useQuery(q.accountBalances());
  const commodities = useQuery(q.commodities());
  const categories = useQuery(q.categories());
  const params = useQuery(q.commodityParams());
  const [openCom, setOpenCom] = useState<string | null>(null);
  const [par, setPar] = useState({ name: "", unit: "", required: false });
  const users = useQuery(q.users());
  const deals = useQuery(q.deals());
  const parties = useQuery(q.parties());
  const [acc, setAcc] = useState({ name: "", kind: "bank" as "bank" | "cash", bank_name: "", account_number: "", ifsc: "", opening: "" });
  const [com, setCom] = useState({ name: "", hsn: "", unit: "quintal" });
  const [cat, setCat] = useState("");
  const [sampleBusy, setSampleBusy] = useState<"generate" | "remove" | null>(null);
  const sampleLoaded = (deals.data ?? []).some((d) => d.is_sample) || (parties.data ?? []).some((p) => p.is_sample);

  async function generateSample() {
    setSampleBusy("generate");
    const { data, error } = await supabase.rpc("generate_sample_data");
    setSampleBusy(null);
    if (error) { toast.error(error.message); return; }
    const result = data as { parties?: number; deals?: number; trucks?: number; payments?: number; adjustments?: number } | null;
    toast.success(`Sample set added: ${result?.deals ?? 0} deals, ${result?.trucks ?? 0} trucks and ${result?.payments ?? 0} payments`);
    void qc.invalidateQueries();
  }
  async function removeSample() {
    if (!window.confirm("Remove all generated sample records? Your own records will not be removed.")) return;
    setSampleBusy("remove");
    const { error } = await supabase.rpc("remove_sample_data");
    setSampleBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success("Generated sample records removed");
    void qc.invalidateQueries();
  }

  async function run(res: PromiseLike<{ error: { message: string } | null }>, msg: string) {
    const { error } = await res;
    if (error) { toast.error(error.message); return false; }
    toast.success(msg); void qc.invalidateQueries(); return true;
  }
  async function addAccount() {
    if (!acc.name.trim()) { toast.error("Enter an account name"); return; }
    const ok = await run(supabase.from("accounts").insert({ name: acc.name.trim(), kind: acc.kind, bank_name: acc.bank_name || null,
      account_number: acc.account_number || null, ifsc: acc.ifsc || null, opening_balance: Number(acc.opening || 0) }), "Account added");
    if (ok) setAcc({ name: "", kind: "bank", bank_name: "", account_number: "", ifsc: "", opening: "" });
  }
  async function addCommodity() {
    if (!com.name.trim()) { toast.error("Enter a commodity name"); return; }
    if (await run(supabase.from("commodities").insert({ name: com.name.trim(), hsn_code: com.hsn || null, quantity_unit: com.unit }), "Commodity added")) setCom({ name: "", hsn: "", unit: "quintal" });
  }
  async function addCategory() {
    if (!cat.trim()) { toast.error("Enter a category name"); return; }
    const name = cat.trim();
    const hidden = (categories.data ?? []).find((c) => !c.active && c.name.toLowerCase() === name.toLowerCase());
    const res = hidden ? supabase.from("expense_categories").update({ active: true }).eq("id", hidden.id) : supabase.from("expense_categories").insert({ name });
    if (await run(res, "Category added")) setCat("");
  }
  async function removeCategory(id: string, name: string) {
    if (!window.confirm(`Remove the expense category "${name}"?`)) return;
    const del = await supabase.from("expense_categories").delete().eq("id", id).select("id");
    if (!del.error && del.data.length > 0) { toast.success("Category removed"); void qc.invalidateQueries(); return; }
    await run(supabase.from("expense_categories").update({ active: false }).eq("id", id), "Category removed from the list; expenses already recorded keep it");
  }
  async function addParam(commodityId: string) {
    const name = par.name.trim();
    if (!name) { toast.error("Enter a parameter name"); return; }
    const hidden = (params.data ?? []).find((p) => p.commodity_id === commodityId && !p.active && p.name.trim().toLowerCase() === name.toLowerCase());
    const res = hidden
      ? supabase.from("commodity_parameters").update({ active: true, unit: par.unit.trim() || null, required: par.required }).eq("id", hidden.id)
      : supabase.from("commodity_parameters").insert({ commodity_id: commodityId, name, unit: par.unit.trim() || null, required: par.required });
    if (await run(res, "Parameter added")) setPar({ name: "", unit: "", required: false });
  }
  async function removeParam(id: string, name: string) {
    if (!window.confirm(`Remove the parameter "${name}"?`)) return;
    const used = await supabase.from("deal_parameters").select("id", { count: "exact", head: true }).eq("parameter_id", id);
    if (!used.error && (used.count ?? 0) === 0) {
      const del = await supabase.from("commodity_parameters").delete().eq("id", id).select("id");
      if (!del.error && del.data.length > 0) { toast.success("Parameter removed"); void qc.invalidateQueries(); return; }
    }
    await run(supabase.from("commodity_parameters").update({ active: false }).eq("id", id), "Parameter removed; deals that already use it keep their values");
  }
  const money = (accounts.data ?? []).filter((a) => a.kind === "cash" || a.kind === "bank" || a.kind === "financial");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section title="Cash & bank accounts" className="lg:col-span-2">
        <Table>
          <TableHeader><TableRow><TableHead>Account</TableHead><TableHead>Type</TableHead><TableHead>Bank / Number</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
          <TableBody>{money.map((a) => (
            <TableRow key={a.id}><TableCell className="font-medium">{a.name}</TableCell><TableCell>{labelize(a.kind)}</TableCell>
              <TableCell>{[a.bank_name, a.account_number].filter(Boolean).join(" · ") || "—"}</TableCell><TableCell className="text-right tabular-nums">{inr(a.balance)}</TableCell></TableRow>
          ))}</TableBody>
        </Table>
        <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-8">
          <Input className="lg:col-span-2" placeholder="Account name" value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} aria-label="Account name" />
          <Select value={acc.kind} onValueChange={(v) => setAcc({ ...acc, kind: v === "cash" ? "cash" : "bank" })}>
            <SelectTrigger aria-label="Account type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="bank">Bank</SelectItem><SelectItem value="cash">Cash</SelectItem></SelectContent>
          </Select>
          <Input placeholder="Bank name" value={acc.bank_name} onChange={(e) => setAcc({ ...acc, bank_name: e.target.value })} aria-label="Bank name" />
          <Input placeholder="Account number" value={acc.account_number} onChange={(e) => setAcc({ ...acc, account_number: e.target.value })} aria-label="Account number" />
          <Input placeholder="IFSC" value={acc.ifsc} onChange={(e) => setAcc({ ...acc, ifsc: e.target.value })} aria-label="IFSC" />
          <Input placeholder="Opening balance" type="number" min="0" step="0.01" value={acc.opening} onChange={(e) => setAcc({ ...acc, opening: e.target.value })} aria-label="Opening balance" />
          <Button onClick={() => void addAccount()}><Plus className="h-4 w-4" />Add account</Button>
        </div>
      </Section>

      <Section title="Commodities">
        <ul className="divide-y text-sm">{(commodities.data ?? []).map((c) => (
          <li key={c.id} className="py-2">
            <div className="flex items-center gap-2"><span className="flex-1 font-medium">{c.name}</span><span className="text-xs text-muted-foreground">{c.hsn_code ? `HSN ${c.hsn_code}` : ""}</span>
              <Button size="sm" variant="ghost" aria-expanded={openCom === c.id} onClick={() => { setOpenCom(openCom === c.id ? null : c.id); setPar({ name: "", unit: "", required: false }); }}>
                Parameters ({(params.data ?? []).filter((p) => p.commodity_id === c.id && p.active).length})</Button>
              <Switch checked={c.active} aria-label={`${c.name} active`} onCheckedChange={(v) => void run(supabase.from("commodities").update({ active: v }).eq("id", c.id), v ? "Commodity enabled" : "Commodity disabled")} /></div>
            <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
              <span className="text-xs text-muted-foreground">Measuring unit</span>
              <QuantityUnitSelect value={c.quantity_unit} label={`Measuring unit for ${c.name}`} onChange={(v) => void run(supabase.from("commodities").update({ quantity_unit: v }).eq("id", c.id).select("id").single(), "Commodity unit saved; existing deals keep their unit")} />
            </div>
            {openCom === c.id && (
              <div className="mt-2 space-y-2 rounded-md border bg-muted/30 p-2">
                {(params.data ?? []).filter((p) => p.commodity_id === c.id && p.active).map((p) => (
                  <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
                    <span className="min-w-0 truncate">{p.name}{p.unit ? <span className="text-muted-foreground"> ({p.unit})</span> : null}</span>
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={p.required} aria-label={`${p.name} compulsory`}
                      onCheckedChange={(v) => void run(supabase.from("commodity_parameters").update({ required: v }).eq("id", p.id), v ? "Parameter is now compulsory" : "Parameter is now optional")} />Compulsory</label>
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remove parameter ${p.name}`} onClick={() => void removeParam(p.id, p.name)}><X className="h-4 w-4" /></Button>
                  </div>
                ))}
                {(params.data ?? []).filter((p) => p.commodity_id === c.id && p.active).length === 0 && <p className="text-xs text-muted-foreground">No parameters. Deals in {c.name} will not ask for any.</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <Input className="h-9 min-w-0 flex-1" placeholder="Parameter name" value={par.name} onChange={(e) => setPar({ ...par, name: e.target.value })} aria-label="New parameter name" />
                  <Input className="h-9 w-24" placeholder="Unit" list="param-units" value={par.unit} onChange={(e) => setPar({ ...par, unit: e.target.value })} aria-label="New parameter unit" />
                  <label className="flex items-center gap-1.5 text-xs"><Switch checked={par.required} onCheckedChange={(v) => setPar({ ...par, required: v })} aria-label="New parameter compulsory" />Compulsory</label>
                  <Button size="sm" variant="outline" onClick={() => void addParam(c.id)}>Add parameter</Button>
                </div>
                <p className="text-xs text-muted-foreground">Choose a suggested unit or type any custom unit. Leave it blank for a unitless parameter.</p>
              </div>
            )}
          </li>
        ))}</ul>
        <datalist id="param-units">{PARAMETER_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        <p className="mt-2 text-xs text-muted-foreground">Parameters are optional. Add them to a commodity only if you want deals to record them.</p>
        <p className="mt-1 text-xs text-muted-foreground">New deals use this measuring unit. Pieces, bags and litres are priced per unit, not converted to kilograms.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Input placeholder="New commodity" value={com.name} onChange={(e) => setCom({ ...com, name: e.target.value })} aria-label="New commodity" />
          <Input placeholder="HSN code" value={com.hsn} onChange={(e) => setCom({ ...com, hsn: e.target.value })} aria-label="HSN code" />
          <QuantityUnitSelect value={com.unit} label="New commodity measuring unit" onChange={(v) => setCom({ ...com, unit: v })} />
          <Button variant="outline" onClick={() => void addCommodity()}>Add</Button>
        </div>
      </Section>

      <Section title="Expense categories">
        <div className="flex flex-wrap gap-1.5">{(categories.data ?? []).filter((c) => c.active).map((c) => (
          <Badge key={c.id} variant="secondary" className="gap-1 pr-1">{c.name}
            <button type="button" className="rounded-sm p-0.5 hover:bg-foreground/10" aria-label={`Remove category ${c.name}`} onClick={() => void removeCategory(c.id, c.name)}><X className="h-3 w-3" /></button></Badge>
        ))}</div>
        <div className="mt-3 flex gap-2">
          <Input placeholder="New expense category" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="New expense category" />
          <Button variant="outline" onClick={() => void addCategory()}>Add</Button>
        </div>
      </Section>

      <Section title="Sample data" className="lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl text-sm text-muted-foreground">
            <p>Add a realistic Maize and Paddy workbook with suppliers, buyers, transporters, trucks, expenses, payments and an adjustment.</p>
            <p className="mt-1">Every generated record is marked as sample. Removal refuses to proceed if your own records use a sample party.</p>
          </div>
          {isAdmin && <div className="flex gap-2">
            <Button variant="outline" disabled={sampleBusy !== null || sampleLoaded} onClick={() => void generateSample()}>{sampleBusy === "generate" ? "Adding…" : "Add sample data"}</Button>
            <Button variant="destructive" disabled={sampleBusy !== null || !sampleLoaded} onClick={() => void removeSample()}>{sampleBusy === "remove" ? "Removing…" : "Remove sample data"}</Button>
          </div>}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{sampleLoaded ? "Sample data is currently loaded." : "No generated sample deals are currently loaded."}{!isAdmin ? " Only an administrator can change this." : ""}</p>
      </Section>

      <Section title="Users" className="lg:col-span-2">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Joined</TableHead><TableHead>Access</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{(users.data ?? []).map((u) => { const admin = u.roles.includes("admin"); return (
            <TableRow key={u.id}><TableCell className="font-medium">{u.full_name ?? "—"}</TableCell><TableCell>{u.email}</TableCell><TableCell>{fmtDate(u.created_at)}</TableCell>
              <TableCell><Badge variant={admin ? "default" : "secondary"}>{admin ? "Administrator" : "Employee"}</Badge></TableCell>
              <TableCell className="text-right">{isAdmin && u.id !== session?.user.id && (admin
                ? <Button size="sm" variant="ghost" onClick={() => void run(supabase.from("user_roles").delete().eq("user_id", u.id).eq("role", "admin"), "Administrator access removed")}>Remove administrator</Button>
                : <Button size="sm" variant="ghost" onClick={() => void run(supabase.from("user_roles").insert({ user_id: u.id, role: "admin" }), "Made administrator")}>Make administrator</Button>)}</TableCell></TableRow>
          ); })}</TableBody>
        </Table>
        <p className="mt-2 text-xs text-muted-foreground">New people join by creating an account on the sign-in screen. Only administrators can delete deals, parties and categories.</p>
      </Section>
    </div>
  );
}
