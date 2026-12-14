import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { DealSummary } from "@/lib/db";
import { isWeightUnit, unitInfo } from "@/lib/measurement-units";
import { fmtDate, inr } from "@/lib/format";

/** Compact, read-only context; all totals come from the deal view, never recalculated here. */
export function DealSummaryToggle({ label, deal, partyId }: { label: string; deal: DealSummary | undefined; partyId: string }) {
  const [expanded, setExpanded] = useState(false);
  const purchase = deal?.supplier_id === partyId;
  const rate = purchase ? deal?.purchase_rate : deal?.selling_rate;
  const unit = !isWeightUnit(deal?.quantity_unit) ? unitInfo(deal?.quantity_unit).singular : unitInfo(purchase ? deal?.purchase_rate_unit : deal?.selling_rate_unit).singular;
  return <div className="min-w-0">
    <button type="button" aria-expanded={expanded} aria-label={`Details for ${label}`} disabled={!deal} onClick={() => setExpanded((v) => !v)} className="flex items-start gap-1 text-left text-primary hover:underline disabled:text-muted-foreground">
      <ChevronRight className={`mt-0.5 h-3.5 w-3.5 shrink-0 transition-transform ${expanded ? "rotate-90" : ""}`} /><span>{label}</span>
    </button>
    {expanded && deal && <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-muted/50 p-2 text-xs">
      <dt className="text-muted-foreground">Product</dt><dd>{deal.commodity_name ?? "—"}</dd>
      <dt className="text-muted-foreground">Deal date</dt><dd>{fmtDate(deal.deal_date)}</dd>
      <dt className="text-muted-foreground">Seller</dt><dd>{deal.supplier_name ?? "—"}</dd>
      <dt className="text-muted-foreground">Buyer</dt><dd>{deal.buyer_name ?? "—"}</dd>
      <dt className="text-muted-foreground">{purchase ? "Purchase rate" : "Sale rate"}</dt><dd>{inr(rate)} / {unit}</dd>
      <dt className="text-muted-foreground">{purchase ? "Purchase total" : "Sale total"}</dt><dd>{inr(purchase ? deal.purchase_total : deal.sales_total)} <span className="text-muted-foreground">(including GST, if applicable)</span></dd>
    </dl>}
  </div>;
}