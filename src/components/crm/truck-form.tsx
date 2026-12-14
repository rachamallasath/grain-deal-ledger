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
import { truckShortage } from "@/lib/calc";
import { num } from "@/lib/format";
import { PartySelect } from "./party-select";

type Truck = Database["public"]["Tables"]["deal_trucks"]["Insert"];
const STATUSES = ["pending_loading", "loaded", "in_transit", "delivered", "cancelled"] as const;

export function TruckDialog({ open, onOpenChange, dealId, truck, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; dealId: string; truck?: Truck | null; onSaved: () => void;
}) {
  const [f, setF] = useState<Truck>({ deal_id: dealId, vehicle_no: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(truck ? { ...truck } : { deal_id: dealId, vehicle_no: "", status: "loaded", supplier_net_kg: 0, freight_amount: 0 }); }, [open, truck, dealId]);
  const set = <K extends keyof Truck>(k: K, v: Truck[K]) => setF((p) => ({ ...p, [k]: v }));
  const sh = truckShortage(Number(f.supplier_net_kg) || 0, f.buyer_net_kg == null ? null : Number(f.buyer_net_kg));

  async function save() {
    if (!f.vehicle_no.trim()) { toast.error("Vehicle number is required"); return; }
    if (f.status === "delivered" && f.buyer_net_kg == null) { toast.error("Enter the buyer net weight for a delivered truck"); return; }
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
          <div className="space-y-1"><Label>Delivery date</Label><Input type="date" value={f.delivery_date ?? ""} onChange={(e) => set("delivery_date", e.target.value || null)} /></div>
          <div className="space-y-1"><Label htmlFor="sup-kg">Supplier net weight (kg)</Label><Input id="sup-kg" type="number" min={0} step="0.001" value={f.supplier_net_kg ?? 0} onChange={(e) => set("supplier_net_kg", Number(e.target.value))} /></div>
          <div className="space-y-1"><Label htmlFor="buy-kg">Buyer net weight (kg)</Label><Input id="buy-kg" type="number" min={0} step="0.001" value={f.buyer_net_kg ?? ""} placeholder="After delivery" onChange={(e) => set("buyer_net_kg", e.target.value === "" ? null : Number(e.target.value))} /></div>
          <div className="space-y-1"><Label htmlFor="freight">Freight amount (₹)</Label><Input id="freight" type="number" min={0} step="0.01" value={f.freight_amount ?? 0} onChange={(e) => set("freight_amount", Number(e.target.value))} /></div>
          <div className="rounded-md bg-muted p-2 text-sm">
            {sh ? <>Shortage: <b>{num(sh.shortageKg)} kg</b> · {num(sh.shortageQtl)} Qtl · {num(sh.shortagePct)}%</> : <span className="text-muted-foreground">Shortage appears once the buyer weight is entered.</span>}
          </div>
          <div className="space-y-1 sm:col-span-2"><Label>Remarks</Label><Textarea rows={2} value={f.remarks ?? ""} onChange={(e) => set("remarks", e.target.value)} /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">Freight advances and payments are recorded with “Pay freight” so each rupee is counted once.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>Save truck</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
