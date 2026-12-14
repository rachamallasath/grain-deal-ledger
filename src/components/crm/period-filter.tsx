import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Period } from "@/lib/periods";

export function PeriodFilter({ period, from, to, onChange }: {
  period: Period; from: string; to: string; onChange: (v: { period: Period; from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={period} onValueChange={(v) => onChange({ period: v as Period, from, to })}>
        <SelectTrigger className="h-9 w-48" aria-label="Date range"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All time</SelectItem>
          <SelectItem value="today">Today</SelectItem>
          <SelectItem value="week">This week</SelectItem>
          <SelectItem value="month">This month</SelectItem>
          <SelectItem value="fy">This financial year</SelectItem>
          <SelectItem value="custom">Custom range</SelectItem>
        </SelectContent>
      </Select>
      {period === "custom" && (
        <>
          <Input type="date" className="h-9 w-40" value={from} onChange={(e) => onChange({ period, from: e.target.value, to })} aria-label="From date" />
          <Input type="date" className="h-9 w-40" value={to} onChange={(e) => onChange({ period, from, to: e.target.value })} aria-label="To date" />
        </>
      )}
    </div>
  );
}
