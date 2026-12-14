import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { inr } from "@/lib/format";
import { Badge } from "@/components/ui/badge";

export function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "good" | "bad" | "neutral" }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-lg font-semibold tabular-nums", tone === "good" && "text-success", tone === "bad" && "text-loss")}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
export function Money({ v, signed }: { v: number | string | null | undefined; signed?: boolean }) {
  const n = Number(v ?? 0);
  return <span className={cn("tabular-nums", signed && n > 0 && "text-success", signed && n < 0 && "text-loss")}>{inr(n)}</span>;
}
export function Section({ title, actions, children, className }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="flex items-center gap-2 no-print">{actions}</div>
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</div>;
}
const statusTone: Record<string, string> = {
  draft: "bg-muted text-muted-foreground", confirmed: "bg-primary/10 text-primary", loading: "bg-warning/15 text-warning",
  in_transit: "bg-warning/15 text-warning", partially_delivered: "bg-primary/10 text-primary", delivered: "bg-success/15 text-success",
  completed: "bg-success/15 text-success", cancelled: "bg-loss/10 text-loss", unsettled: "bg-loss/10 text-loss",
  partially_settled: "bg-warning/15 text-warning", settled: "bg-success/15 text-success", pending_loading: "bg-muted text-muted-foreground",
  loaded: "bg-primary/10 text-primary", posted: "bg-success/15 text-success",
};
export function StatusBadge({ s }: { s: string | null | undefined }) {
  const v = s ?? "";
  return <Badge variant="outline" className={cn("border-0 font-medium", statusTone[v])}>{v.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}</Badge>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p><div className="text-sm font-medium">{children}</div></div>;
}
