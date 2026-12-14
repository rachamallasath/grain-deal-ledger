import { settleHint } from "./expense-form";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { inr } from "@/lib/format";
import { PartySelect } from "./party-select";
import { isWeightUnit } from "@/lib/measurement-units";

type Truck = Database["public"]["Tables"]["deal_trucks"]["Insert"];
type RateUnit = Database["public"]["Enums"]["rate_unit"];
const STATUSES = ["pending_loading", "loaded", "in_transit", "delivered", "cancelled"] as const;
const UNITS: { value: RateUnit; label: string }[] = [
  { value: "kg", label: "Per kilogram" },
  { value: "quintal", label: "Per quintal" },
  { value: "mt", label: "Per metric ton" },
];

/** Freight is entered as a charge per quintal / metric ton; the total follows the loading weight. */
export function TruckDialog({ open, onOpenChange, dealId, truck, rateUnit = "quintal", onSaved, quantityUnit = "quintal" }: {
  open: boolean; onOpenChange: (o: boolean) => void; dealId: string; truck?: Truck | null;
  rateUnit?: RateUnit; onSaved: () => void;
  quantityUnit?: string;
}) {
  const [f, setF] = useState<Truck>({ deal_id: dealId, vehicle_no: "" });
  const [busy, setBusy] = useState(false);
  const weightBased = isWeightUnit(quantityUnit);
  useEffect(() => {
    if (open) setF(truck ? { ...truck } : { deal_id: dealId, vehicle_no: "", status: "pending_loading", supplier_net_kg: 0, freight_rate: weightBased ? 0 : null, freight_amount: 0, freight_rate_unit: rateUnit, paid_by: "us", payer: "us" });
  }, [open, truck, dealId, rateUnit, weightBased]);
  const set = <K extends keyof Truck>(k: K, v: Truck[K]) => setF((p) => ({ ...p, [k]: v }));

  const unit = (f.freight_rate_unit ?? rateUnit) as RateUnit;
  const perMetricTon = unit === "mt";
  const unitLabel = perMetricTon ? "metric ton" : unit === "kg" ? "kilogram" : "quintal";
  const freightQty = f.freight_qty_kg ?? f.buyer_net_kg ?? 0;
  const freight = Math.round((Number(f.freight_rate) || 0) * Number(freightQty) / (perMetricTon ? 1000 : unit === "kg" ? 1 : 100) * 100) / 100;

  async function save() {
    if (!f.vehicle_no.trim()) { toast.error("Vehicle number is required"); return; }
    if (f.status === "delivered" && (weightBased ? f.buyer_net_kg : f.buyer_quantity) == null) { toast.error("Enter the unloading quantity in the Buyer tab first"); return; }
    setBusy(true);
    const { id, created_at: _c, updated_at: _u, ...payload } = f;
    const clean = { ...payload, vehicle_no: f.vehicle_no.toUpperCase().trim() };
    const res = id ? await supabase.from("deal_trucks").update(clean).eq("id", id) : await supabase.from("deal_trucks").insert(clean);
    setBusy(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success(id ? "Truck updated" : "Truck added");
    onSaved(); onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{f.id ? "Edit truck" : "Add truck"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="vehicle">Vehicle registration no. *</Label><Input id="vehicle" value={f.vehicle_no} onChange={(e) => set("vehicle_no", e.target.value)} placeholder="KA01AB1234" /></div>
          <div className="space-y-1"><Label>Transport company</Label><PartySelect role="transporter" value={f.transporter_id ?? null} onChange={(v) => set("transporter_id", v)} placeholder="Search transporter" /></div>
          <div className="space-y-1"><Label>Driver name</Label><Input value={f.driver_name ?? ""} onChange={(e) => set("driver_name", e.target.value)} /></div>
          <div className="space-y-1"><Label>Driver mobile</Label><Input value={f.driver_mobile ?? ""} onChange={(e) => set("driver_mobile", e.target.value)} /></div>
          <div className="space-y-1"><Label>LR / Bilty no.</Label><Input value={f.lr_no ?? ""} onChange={(e) => set("lr_no", e.target.value)} /></div>
          <div className="space-y-1"><Label>Status</Label>
            <Select value={f.status ?? "pending_loading"} onValueChange={(v) => set("status", v as (typeof STATUSES)[number])}>
              <SelectTrigger aria-label="Truck status"><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s.replace(/_/g, " ")}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><Label>Loading date</Label><Input type="date" value={f.loading_date ?? ""} onChange={(e) => set("loading_date", e.target.value || null)} /></div>
          <div className="space-y-1"><Label>Cost borne by</Label>
            <Select value={f.paid_by ?? "us"} onValueChange={(v) => setF((p) => ({ ...p, paid_by: v, payer: (p.payer ?? "us") === (p.paid_by ?? "us") ? v : (p.payer ?? "us") }))}>
              <SelectTrigger aria-label="Freight cost borne by"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="supplier">Seller</SelectItem><SelectItem value="buyer">Buyer</SelectItem><SelectItem value="us">Us</SelectItem></SelectContent>
            </Select></div>
          <div className="space-y-1"><Label>Paid by</Label>
            <Select value={f.payer ?? "us"} onValueChange={(v) => set("payer", v)}>
              <SelectTrigger aria-label="Freight paid by"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="supplier">Seller</SelectItem><SelectItem value="buyer">Buyer</SelectItem><SelectItem value="us">Us</SelectItem></SelectContent>
            </Select></div>
          {weightBased ? <><div className="space-y-1"><Label>Charge unit</Label>
            <Select value={unit} onValueChange={(v) => set("freight_rate_unit", v as RateUnit)}>
              <SelectTrigger aria-label="Freight charge unit"><SelectValue /></SelectTrigger>
              <SelectContent>{UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1"><Label htmlFor="freight">Agreed freight price per {unitLabel} (₹)</Label>
            <Input id="freight" type="number" min={0} step="0.01" value={f.freight_rate ?? 0} onChange={(e) => set("freight_rate", Number(e.target.value))} />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">Freight is worked out from the unloaded weight entered in the Buyer tab. Freight for this truck: {inr(freight)}.</p></> : <div className="space-y-1"><Label htmlFor="direct-freight">Agreed freight amount (₹)</Label><Input id="direct-freight" type="number" min={0} step="0.01" value={f.freight_amount ?? 0} onChange={(e) => set("freight_amount", Number(e.target.value))} /></div>}
          <p className="text-xs text-muted-foreground sm:col-span-2">{settleHint(f.paid_by ?? "us", f.payer ?? "us")}</p>
          <div className="space-y-1 sm:col-span-2"><Label>Remarks</Label><Textarea rows={2} value={f.remarks ?? ""} onChange={(e) => set("remarks", e.target.value)} /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">Freight advances and payments are recorded with “Pay freight” so each rupee is counted once.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>Save truck</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
