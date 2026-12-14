import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { q } from "@/lib/db";
import { equivalentRates, type RateUnit } from "@/lib/calc";
import { inr, today } from "@/lib/format";
import { missingRequired, paramKey, type ParamSide } from "@/lib/parameters";
import { AgreedParamInputs } from "./deal-parameters";
import { PartySelect } from "./party-select";
import { Section } from "./ui-bits";
import { fromStoredQuantity, toStoredQuantity, isWeightUnit, unitInfo } from "@/lib/measurement-units";

type Deal = Database["public"]["Tables"]["deals"]["Row"];
type Insert = Database["public"]["Tables"]["deals"]["Insert"];
const STATUSES = ["draft", "confirmed", "loading", "in_transit", "partially_delivered", "delivered", "completed", "cancelled"] as const;

export function DealForm({ deal, onSaved, onCancel }: { deal?: Deal; onSaved: (id: string) => void; onCancel?: () => void }) {
  const commodities = useQuery(q.commodities());
  const [f, setF] = useState<Insert>(() => deal ? { ...deal } : {
    deal_date: today(), commodity_id: "", supplier_id: "", buyer_id: "", purchase_rate: 0, purchase_rate_unit: "quintal",
    selling_rate: 0, selling_rate_unit: "quintal", status: "confirmed", p_gst_pct: 0, s_gst_pct: 0,
  });
  const [busy, setBusy] = useState(false);
  const paramDefs = useQuery(q.commodityParams());
  const savedParams = useQuery({ ...q.dealParams(deal?.id ?? ""), enabled: !!deal });
  const [pv, setPv] = useState<Record<string, string>>({});
  const [pvLoaded, setPvLoaded] = useState(false);
  useEffect(() => {
    if (pvLoaded || !savedParams.data) return;
    const next: Record<string, string> = {};
    for (const r of savedParams.data) next[paramKey(r.side as ParamSide, r.parameter_id)] = r.agreed_value ?? "";
    setPv(next); setPvLoaded(true);
  }, [savedParams.data, pvLoaded]);
  const defs = (paramDefs.data ?? []).filter((d) => d.active && d.commodity_id === f.commodity_id);
  const setParam = (key: string, v: string) => setPv((p) => ({ ...p, [key]: v }));
  const set = <K extends keyof Insert>(k: K, v: Insert[K]) => setF((p) => ({ ...p, [k]: v }));
  const pr = equivalentRates(Number(f.purchase_rate) || 0, (f.purchase_rate_unit ?? "quintal") as RateUnit);
  const sr = equivalentRates(Number(f.selling_rate) || 0, (f.selling_rate_unit ?? "quintal") as RateUnit);
  const comm = commodities.data?.find((c) => c.id === f.commodity_id);
  const quantityUnit = deal?.quantity_unit ?? comm?.quantity_unit ?? "quintal";
  const weightBased = isWeightUnit(quantityUnit);

  async function save() {
    if (!f.commodity_id) { toast.error("Choose a commodity"); return; }
    if (!f.supplier_id) { toast.error("Choose a supplier"); return; }
    if (!f.buyer_id) { toast.error("Choose a buyer"); return; }
    if (!(Number(f.purchase_rate) > 0) || !(Number(f.selling_rate) > 0)) { toast.error("Enter purchase and selling rates"); return; }
    const missing = missingRequired(defs, pv);
    if (missing[0]) { toast.error(`Enter the agreed ${missing[0]}`); return; }
    setBusy(true);
    const { id: _id, deal_no: _n, created_at: _c, updated_at: _u, created_by: _b, ...payload } = f;
    const clean = { ...Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, v === "" ? null : v])), quantity_unit: quantityUnit } as Insert;
    const res = deal
      ? await supabase.from("deals").update(clean).eq("id", deal.id).select("id").single()
      : await supabase.from("deals").insert(clean).select("id").single();
    if (res.error || !res.data) { setBusy(false); toast.error(res.error?.message ?? "Could not save deal"); return; }
    if (defs.length > 0) {
      const dealId = res.data.id;
      const rows = defs.flatMap((d) => (["supplier", "buyer"] as const).map((side) => ({
        deal_id: dealId, parameter_id: d.id, side, agreed_value: (pv[paramKey(side, d.id)] ?? "").trim() || null })));
      const saved = await supabase.from("deal_parameters").upsert(rows, { onConflict: "deal_id,parameter_id,side" });
      if (saved.error) toast.error(`Deal saved, but the parameters were not: ${saved.error.message}`);
    }
    setBusy(false);
    toast.success(deal ? "Deal updated" : "Deal created");
    onSaved(res.data.id);
  }

  const RateBlock = ({ side }: { side: "purchase" | "selling" }) => {
    const rk = side === "purchase" ? "purchase_rate" : "selling_rate";
    const uk = side === "purchase" ? "purchase_rate_unit" : "selling_rate_unit";
    const eq = side === "purchase" ? pr : sr;
    return (
      <div className="space-y-1">
        <Label htmlFor={rk}>{side === "purchase" ? "Purchase rate *" : "Selling rate *"}</Label>
        <div className="flex gap-2">
          <Input id={rk} type="number" min={0} step="0.01" value={f[rk] ?? 0} onChange={(e) => set(rk, Number(e.target.value))} />
          {weightBased ? <Select value={f[uk] ?? "quintal"} onValueChange={(v) => set(uk, v as RateUnit)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="kg">₹ / Kilogram</SelectItem><SelectItem value="quintal">₹ / Quintal</SelectItem><SelectItem value="mt">₹ / Metric Ton</SelectItem></SelectContent>
          </Select> : <span className="self-center whitespace-nowrap text-sm text-muted-foreground">₹ / {unitInfo(quantityUnit).singular}</span>}
        </div>
        {weightBased && <p className="text-xs text-muted-foreground">= {inr(eq.perQuintal)} / Qtl · {inr(eq.perMt)} / MT · {inr(eq.perKg)} / kg</p>}
      </div>
    );
  };

  const GstBlock = ({ p }: { p: "p" | "s" }) => (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="flex items-center gap-2 text-sm sm:col-span-3"><Switch checked={!!f[`${p}_gst_applicable`]} onCheckedChange={(v) => set(`${p}_gst_applicable`, v)} />GST applicable</label>
      {f[`${p}_gst_applicable`] && (<>
        <div className="space-y-1"><Label>GST %</Label><Input type="number" min={0} max={100} step="0.01" value={f[`${p}_gst_pct`] ?? 0} onChange={(e) => set(`${p}_gst_pct`, Number(e.target.value))} /></div>
        <div className="space-y-1"><Label>Tax type</Label>
          <Select value={f[`${p}_gst_type`] ?? "intra"} onValueChange={(v) => set(`${p}_gst_type`, v as "intra" | "inter")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="intra">Within state (CGST + SGST)</SelectItem><SelectItem value="inter">Inter-state (IGST)</SelectItem></SelectContent>
          </Select></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={!!f[`${p}_tax_inclusive`]} onCheckedChange={(v) => set(`${p}_tax_inclusive`, v)} />Rate includes tax</label>
        <div className="space-y-1"><Label>HSN code</Label><Input value={f[`${p}_hsn`] ?? comm?.hsn_code ?? ""} onChange={(e) => set(`${p}_hsn`, e.target.value)} /></div>
        <div className="space-y-1"><Label>Invoice no.</Label><Input value={f[`${p}_invoice_no`] ?? ""} onChange={(e) => set(`${p}_invoice_no`, e.target.value)} /></div>
        <div className="space-y-1"><Label>Invoice date</Label><Input type="date" value={f[`${p}_invoice_date`] ?? ""} onChange={(e) => set(`${p}_invoice_date`, e.target.value)} /></div>
      </>)}
    </div>
  );

  return (
    <div className="space-y-4">
      <Section title="Deal">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><Label htmlFor="deal_date">Deal date *</Label><Input id="deal_date" type="date" value={f.deal_date ?? ""} onChange={(e) => set("deal_date", e.target.value)} /></div>
          <div className="space-y-1"><Label>Commodity *</Label>
            <Select value={f.commodity_id || ""} onValueChange={(v) => { const selectedUnit = commodities.data?.find((c) => c.id === v)?.quantity_unit ?? "quintal"; setF((p) => ({ ...p, commodity_id: v, ...(!deal && (selectedUnit === "kg" || selectedUnit === "quintal" || selectedUnit === "mt") ? { purchase_rate_unit: selectedUnit, selling_rate_unit: selectedUnit } : {}) })); }}>
              <SelectTrigger aria-label="Commodity"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{(commodities.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><Label htmlFor="exp_qty">Expected quantity ({unitInfo(quantityUnit).short})</Label>
            <Input id="exp_qty" type="number" min={0} step="0.001" value={weightBased ? (f.expected_qty_kg != null ? fromStoredQuantity(Number(f.expected_qty_kg), quantityUnit) : "") : (f.expected_quantity ?? "")} onChange={(e) => weightBased ? set("expected_qty_kg", e.target.value === "" ? null : toStoredQuantity(Number(e.target.value), quantityUnit)) : set("expected_quantity", e.target.value === "" ? null : Number(e.target.value))} /></div>
          <div className="space-y-1"><Label>Expected delivery date</Label><Input type="date" value={f.expected_delivery_date ?? ""} onChange={(e) => set("expected_delivery_date", e.target.value)} /></div>
          {deal && (
            <div className="space-y-1"><Label>Operational status</Label>
              <Select value={f.status ?? "confirmed"} onValueChange={(v) => set("status", v as (typeof STATUSES)[number])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s.replace(/_/g, " ")}</SelectItem>)}</SelectContent>
              </Select></div>
          )}
          {!deal && (
            <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={f.status === "draft"} onCheckedChange={(v) => set("status", v ? "draft" : "confirmed")} />Save as draft (no accounting yet)</label>
          )}
        </div>
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Supplier / Purchase">
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="supplier">Supplier *</Label><PartySelect id="supplier" role="supplier" value={f.supplier_id || null} onChange={(v) => set("supplier_id", v ?? "")} placeholder="Search supplier" /></div>
            <RateBlock side="purchase" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Loading location</Label><Input value={f.loading_location ?? ""} onChange={(e) => set("loading_location", e.target.value)} /></div>
              <div className="space-y-1"><Label>Purchase date</Label><Input type="date" value={f.purchase_date ?? ""} onChange={(e) => set("purchase_date", e.target.value)} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Payment terms</Label><Input value={f.supplier_payment_terms ?? ""} onChange={(e) => set("supplier_payment_terms", e.target.value)} placeholder="e.g. 50% advance, balance on loading" /></div>
            </div>
            <AgreedParamInputs defs={defs} side="supplier" values={pv} onChange={setParam} />
            <GstBlock p="p" />
          </div>
        </Section>
        <Section title="Buyer / Sales">
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="buyer">Buyer *</Label><PartySelect id="buyer" role="buyer" value={f.buyer_id || null} onChange={(v) => set("buyer_id", v ?? "")} placeholder="Search buyer" /></div>
            <RateBlock side="selling" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Delivery location</Label><Input value={f.delivery_location ?? ""} onChange={(e) => set("delivery_location", e.target.value)} /></div>
              <div className="space-y-1"><Label>Delivery date</Label><Input type="date" value={f.delivery_date ?? ""} onChange={(e) => set("delivery_date", e.target.value)} /></div>
              <div className="space-y-1 sm:col-span-2"><Label>Payment terms</Label><Input value={f.buyer_payment_terms ?? ""} onChange={(e) => set("buyer_payment_terms", e.target.value)} placeholder="e.g. 15 days after delivery" /></div>
            </div>
            <AgreedParamInputs defs={defs} side="buyer" values={pv} onChange={setParam} />
            <GstBlock p="s" />
          </div>
        </Section>
      </div>
      <Section title="Remarks"><Textarea rows={2} value={f.remarks ?? ""} onChange={(e) => set("remarks", e.target.value)} /></Section>
      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button onClick={() => void save()} disabled={busy}>{deal ? "Save changes" : "Create deal"}</Button>
      </div>
    </div>
  );
}
