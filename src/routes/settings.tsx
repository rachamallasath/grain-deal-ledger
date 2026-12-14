import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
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
  const users = useQuery(q.users());
  const [acc, setAcc] = useState({ name: "", kind: "bank" as "bank" | "cash", bank_name: "", account_number: "", ifsc: "", opening: "" });
  const [com, setCom] = useState({ name: "", hsn: "" });
  const [cat, setCat] = useState("");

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
    if (await run(supabase.from("commodities").insert({ name: com.name.trim(), hsn_code: com.hsn || null }), "Commodity added")) setCom({ name: "", hsn: "" });
  }
  async function addCategory() {
    if (!cat.trim()) { toast.error("Enter a category name"); return; }
    if (await run(supabase.from("expense_categories").insert({ name: cat.trim() }), "Category added")) setCat("");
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
        <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <Input className="lg:col-span-2" placeholder="Account name" value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} aria-label="Account name" />
          <Select value={acc.kind} onValueChange={(v) => setAcc({ ...acc, kind: v === "cash" ? "cash" : "bank" })}>
            <SelectTrigger aria-label="Account type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="bank">Bank</SelectItem><SelectItem value="cash">Cash</SelectItem></SelectContent>
          </Select>
          <Input placeholder="Bank name" value={acc.bank_name} onChange={(e) => setAcc({ ...acc, bank_name: e.target.value })} aria-label="Bank name" />
          <Input placeholder="Account number" value={acc.account_number} onChange={(e) => setAcc({ ...acc, account_number: e.target.value })} aria-label="Account number" />
          <Input placeholder="Opening balance" type="number" min="0" step="0.01" value={acc.opening} onChange={(e) => setAcc({ ...acc, opening: e.target.value })} aria-label="Opening balance" />
          <Button onClick={() => void addAccount()}><Plus className="h-4 w-4" />Add account</Button>
        </div>
      </Section>

      <Section title="Commodities">
        <ul className="divide-y text-sm">{(commodities.data ?? []).map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2"><span className="flex-1 font-medium">{c.name}</span><span className="text-xs text-muted-foreground">{c.hsn_code ? `HSN ${c.hsn_code}` : ""}</span>
            <Switch checked={c.active} aria-label={`${c.name} active`} onCheckedChange={(v) => void run(supabase.from("commodities").update({ active: v }).eq("id", c.id), v ? "Commodity enabled" : "Commodity disabled")} /></li>
        ))}</ul>
        <div className="mt-3 flex gap-2">
          <Input placeholder="New commodity" value={com.name} onChange={(e) => setCom({ ...com, name: e.target.value })} aria-label="New commodity" />
          <Input className="w-32" placeholder="HSN code" value={com.hsn} onChange={(e) => setCom({ ...com, hsn: e.target.value })} aria-label="HSN code" />
          <Button variant="outline" onClick={() => void addCommodity()}>Add</Button>
        </div>
      </Section>

      <Section title="Expense categories">
        <div className="flex flex-wrap gap-1.5">{(categories.data ?? []).map((c) => <Badge key={c.id} variant="secondary">{c.name}</Badge>)}</div>
        <div className="mt-3 flex gap-2">
          <Input placeholder="New expense category" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="New expense category" />
          <Button variant="outline" onClick={() => void addCategory()}>Add</Button>
        </div>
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
