import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { q } from "@/lib/db";
import { paramKey, type ParamDef, type ParamSide } from "@/lib/parameters";
import { Section } from "./ui-bits";

const sideWord = (side: ParamSide) => (side === "supplier" ? "Seller" : "Buyer");

/** Agreed-value inputs shown inside the deal form for one side. Returns nothing when the commodity has no parameters. */
export function AgreedParamInputs({ defs, side, values, onChange }: {
  defs: ParamDef[]; side: ParamSide; values: Record<string, string>; onChange: (key: string, v: string) => void;
}) {
  if (defs.length === 0) return null;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="text-xs font-medium text-muted-foreground">Agreed parameters</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {defs.map((d) => {
          const key = paramKey(side, d.id);
          return (
            <div key={d.id} className="space-y-1">
              <Label htmlFor={key}>{d.name}{d.unit ? ` (${d.unit})` : ""}{d.required ? " *" : ""}</Label>
              <Input id={key} aria-label={`${sideWord(side)} agreed ${d.name}`} value={values[key] ?? ""} placeholder={d.required ? "Required" : "Optional"}
                onChange={(e) => onChange(key, e.target.value)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Agreed and actual values for one side of a deal, shown on the Supplier and Buyer tabs. */
export function DealParametersPanel({ dealId, commodityId, side, locked }: { dealId: string; commodityId: string; side: ParamSide; locked: boolean }) {
  const qc = useQueryClient();
  const defs = useQuery(q.commodityParams());
  const stored = useQuery(q.dealParams(dealId));
  const [draft, setDraft] = useState<Record<string, { agreed: string; actual: string }>>({});
  const [busy, setBusy] = useState(false);
  const rows = (stored.data ?? []).filter((r) => r.side === side);
  const shown = (defs.data ?? []).filter((d) => d.commodity_id === commodityId && (d.active || rows.some((r) => r.parameter_id === d.id)));

  useEffect(() => {
    if (!stored.data) return;
    const next: Record<string, { agreed: string; actual: string }> = {};
    for (const r of stored.data) if (r.side === side) next[r.parameter_id] = { agreed: r.agreed_value ?? "", actual: r.actual_value ?? "" };
    setDraft(next);
  }, [stored.data, side]);

  if (shown.length === 0) return null;
  const get = (id: string) => draft[id] ?? { agreed: "", actual: "" };
  const set = (id: string, patch: Partial<{ agreed: string; actual: string }>) => setDraft((p) => ({ ...p, [id]: { ...(p[id] ?? { agreed: "", actual: "" }), ...patch } }));

  async function save() {
    const missing = shown.filter((d) => d.active && d.required && !get(d.id).agreed.trim());
    const first = missing[0];
    if (first) { toast.error(`Enter the agreed ${first.name}`); return; }
    setBusy(true);
    const { error } = await supabase.from("deal_parameters").upsert(
      shown.map((d) => ({ deal_id: dealId, parameter_id: d.id, side, agreed_value: get(d.id).agreed.trim() || null, actual_value: get(d.id).actual.trim() || null })),
      { onConflict: "deal_id,parameter_id,side" });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Parameters saved");
    void qc.invalidateQueries();
  }

  return (
    <Section title={side === "supplier" ? "Parameters (purchase)" : "Parameters (sale)"}
      actions={!locked && <Button size="sm" variant="outline" disabled={busy} onClick={() => void save()}>Save parameters</Button>}>
      <Table>
        <TableHeader><TableRow><TableHead>Parameter</TableHead><TableHead>Unit</TableHead><TableHead>Agreed</TableHead><TableHead>Actual</TableHead></TableRow></TableHeader>
        <TableBody>{shown.map((d) => (
          <TableRow key={d.id}>
            <TableCell className="font-medium">{d.name}{d.required ? " *" : ""}</TableCell>
            <TableCell className="text-muted-foreground">{d.unit ?? "—"}</TableCell>
            <TableCell><Input className="h-9 w-32" aria-label={`${sideWord(side)} agreed ${d.name}`} disabled={locked} value={get(d.id).agreed} onChange={(e) => set(d.id, { agreed: e.target.value })} /></TableCell>
            <TableCell><Input className="h-9 w-32" aria-label={`${sideWord(side)} actual ${d.name}`} disabled={locked} value={get(d.id).actual} placeholder="As measured" onChange={(e) => set(d.id, { actual: e.target.value })} /></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table>
      <p className="mt-2 text-xs text-muted-foreground">Agreed is what was settled in the deal; actual is what was found at {side === "supplier" ? "loading" : "unloading"}.</p>
    </Section>
  );
}
