import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr } from "@/lib/format";
import { autoFill, type SettlementItem } from "@/lib/settlement-allocations";
import type { DealSummary } from "@/lib/db";
import { DealSummaryToggle } from "./deal-summary-toggle";

export function SettlementAllocationPanel({ title, items, values, onChange, amount, loading, deals, partyId }: {
  title: string; items: SettlementItem[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void; amount: number; loading: boolean;
  deals: DealSummary[]; partyId: string;
}) {
  const total = Object.values(values).reduce((s, v) => s + (Number(v) || 0), 0);
  return <section aria-label={title} className="rounded-md border p-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-medium">{title}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => onChange(autoFill(items, amount))} disabled={loading || !(amount > 0)}>Auto-fill oldest first</Button>
    </div>
    {loading ? <p className="text-xs text-muted-foreground">Loading deals and trucks…</p> : items.length === 0 ? <p className="text-xs text-muted-foreground">No deals or unpaid freight trucks for this party.</p> :
      <div className="max-h-48 space-y-2 overflow-y-auto">{items.map((item) => <div key={item.key} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 text-sm">
        <div className="min-w-0"><DealSummaryToggle label={item.label} deal={deals.find((d) => d.id === item.key.split("|")[0])} partyId={partyId} /><p className="text-xs text-muted-foreground">Due {inr(item.due)}</p></div>
        <Input aria-label={`${title}: ${item.label}`} className="h-8" type="number" min={0} step="0.01" value={values[item.key] ?? ""} onChange={(e) => onChange({ ...values, [item.key]: e.target.value })} />
      </div>)}</div>}
    <p className="mt-2 text-xs text-muted-foreground">Allocated {inr(total)} · Not linked to a deal {inr(Math.max(amount - total, 0))}</p>
    <p className="mt-1 text-xs text-muted-foreground">Enter an amount against each deal or truck. Any unlinked amount changes the party account only.</p>
  </section>;
}