import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { today } from "@/lib/format";

export type WeighMode = "loading" | "unloading";
export type WeighTruck = { id: string; vehicle_no: string; supplier_net_kg: number | null; buyer_net_kg: number | null; loading_date: string | null; delivery_date: string | null };

/** Loading weight is entered on the purchase side, unloading weight on the sale side. */
export function WeightDialog({ open, onOpenChange, mode, truck, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; mode: WeighMode; truck: WeighTruck | null; onSaved: () => void;
}) {
  const load = mode === "loading";
  const [w, setW] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || !truck) return;
    const v = load ? truck.supplier_net_kg : truck.buyer_net_kg;
    setW(v != null && Number(v) > 0 ? String(v) : "");
    setDate((load ? truck.loading_date : truck.delivery_date) ?? today());
  }, [open, truck, load]);

  async function save() {
    if (!truck) return;
    const kgv = Number(w);
    if (!(kgv > 0)) { toast.error("Enter the net weight in kg"); return; }
    setBusy(true);
    const patch = load
      ? { supplier_net_kg: kgv, loading_date: date || null, status: "loaded" as const }
      : { buyer_net_kg: kgv, delivery_date: date || null, status: "delivered" as const };
    const res = await supabase.from("deal_trucks").update(patch).eq("id", truck.id);
    setBusy(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success(load ? "Loading weight saved" : "Unloading weight saved");
    onSaved(); onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{load ? "Loading weight" : "Unloading weight"} · {truck?.vehicle_no}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1"><Label htmlFor="net-kg">{load ? "Net weight at loading (kg)" : "Net weight at unloading (kg)"}</Label>
            <Input id="net-kg" type="number" min={0} step="0.001" value={w} onChange={(e) => setW(e.target.value)} autoFocus /></div>
          <div className="space-y-1"><Label htmlFor="weigh-date">{load ? "Loading date" : "Unloading date"}</Label>
            <Input id="weigh-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>Save weight</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
