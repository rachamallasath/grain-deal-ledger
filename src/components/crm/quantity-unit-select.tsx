import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COMMODITY_UNITS, unitInfo } from "@/lib/measurement-units";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function QuantityUnitSelect({ value, onChange, label, weightOnly = false, disabled = false }: {
  value: string; onChange: (unit: string) => void; label: string; weightOnly?: boolean; disabled?: boolean;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const known = COMMODITY_UNITS.some((u) => u.value === value);
  return <div className="space-y-1"><Select value={unitInfo(value).value} onValueChange={(v) => { if (v === "__custom") { setCustom(value); setCustomOpen(true); } else { onChange(v); setCustomOpen(false); } }} disabled={disabled}>
    <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
    <SelectContent>{COMMODITY_UNITS.filter((u) => !weightOnly || u.weight).map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
      {!known && value && <SelectItem value={value}>{value} (custom)</SelectItem>}
      {!weightOnly && <SelectItem value="__custom">Custom unit…</SelectItem>}
    </SelectContent>
  </Select>{customOpen && <div className="flex gap-1"><Input aria-label={`${label} custom unit`} placeholder="e.g. board foot" maxLength={80} value={custom} onChange={(e) => setCustom(e.target.value)} /><Button type="button" size="sm" variant="outline" disabled={!custom.trim() || disabled} onClick={() => { onChange(custom.trim()); setCustomOpen(false); }}>Use unit</Button></div>}</div>;
}