import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Paperclip, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { AppShell } from "@/components/crm/app-shell";
import { DealForm } from "@/components/crm/deal-form";
import { TruckDialog } from "@/components/crm/truck-form";
import { ExpenseDialog } from "@/components/crm/expense-form";
import { PaymentDialog, type PaymentPreset } from "@/components/crm/payment-form";
import { AdjustmentsList } from "@/components/crm/adjustment-form";
import { WeightDialog, type WeighMode, type WeighTruck } from "@/components/crm/weight-dialog";
import { DocumentsPanel } from "@/components/crm/documents-panel";
import { SettlementsList } from "@/components/crm/settlement-form";
import { DealParametersPanel } from "@/components/crm/deal-parameters";
import { DealBreakdown } from "@/components/crm/deal-breakdown";
import { LedgerTable } from "@/components/crm/ledger-table";
import { Empty, Field, Money, Section, StatCard, StatusBadge } from "@/components/crm/ui-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { q, n, type DealSummary } from "@/lib/db";
import { fmtDate, inr, kg, labelize, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { isWeightUnit, quantityLabel, unitInfo, fromStoredQuantity } from "@/lib/measurement-units";

type Side = Database["public"]["Enums"]["expense_side"];
type TruckRow = Database["public"]["Tables"]["deal_trucks"]["Row"];
type ExpenseRow = Database["public"]["Tables"]["deal_expenses"]["Row"];
const TABS = ["supplier", "buyer", "transport", "ledger"];
const paidByLabel = (value: string | null | undefined) => value === "supplier" ? "Seller" : value === "buyer" ? "Buyer" : "Us";

export const Route = createFileRoute("/deals/$dealId")({
  validateSearch: z.object({ tab: z.string().optional() }),
  head: () => pageHead("Deal", "Deal details: supplier, buyer, transportation, ledger and profit."),
  component: () => <AppShell title="Deal"><DealBody /></AppShell>,
});

function DealBody() {
  const { dealId } = Route.useParams();
  const { tab } = Route.useSearch();
  const nav = Route.useNavigate();
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries();
  const deal = useQuery(q.deal(dealId));
  const trucks = useQuery(q.trucks(dealId));
  const expenses = useQuery(q.expenses(dealId));
  const ledger = useQuery(q.dealLedger(dealId));
  const rateUnit = useQuery({
    queryKey: ["deal-rate-unit", dealId],
    queryFn: async () => {
      const r = await supabase.from("deals").select("purchase_rate_unit").eq("id", dealId).single();
      if (r.error) throw new Error(r.error.message);
      return r.data.purchase_rate_unit;
    },
  });
  const [editOpen, setEditOpen] = useState(false);
  const [truckOpen, setTruckOpen] = useState(false);
  const [truckEdit, setTruckEdit] = useState<TruckRow | null>(null);
  const [expOpen, setExpOpen] = useState(false);
  const [expSide, setExpSide] = useState<Side>("supplier");
  const [expEdit, setExpEdit] = useState<ExpenseRow | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [proof, setProof] = useState<{ title: string; link: { expense_id: string; deal_id: string } } | null>(null);
  const [weigh, setWeigh] = useState<{ mode: WeighMode; truck: WeighTruck } | null>(null);
  const [preset, setPreset] = useState<PaymentPreset>({});
  const raw = useQuery({
    queryKey: ["deal", dealId, "raw"], enabled: editOpen,
    queryFn: async () => { const r = await supabase.from("deals").select("*").eq("id", dealId).maybeSingle(); if (r.error) throw new Error(r.error.message); return r.data; },
  });

  if (deal.isLoading) return <p className="text-sm text-muted-foreground">Loading deal…</p>;
  const d = deal.data;
  if (!d) return <Empty>This deal could not be found. <Link to="/deals" className="text-primary">Back to deals</Link></Empty>;
  const weightBased = isWeightUnit(d.quantity_unit);
  const unit = unitInfo(d.quantity_unit);
  const locked = d.status === "cancelled";
  const active = TABS.includes(tab ?? "") ? (tab as string) : "supplier";
  const tr = trucks.data ?? [];
  const ex = expenses.data ?? [];
  const led = ledger.data ?? [];

  function pay(p: PaymentPreset) { setPreset(p); setPayOpen(true); }
  function addExpense(side: Side) { setExpSide(side); setExpEdit(null); setExpOpen(true); }
  async function editExpense(id: string) {
    const r = await supabase.from("deal_expenses").select("*").eq("id", id).single();
    if (r.error) { toast.error(r.error.message); return; }
    setExpSide(r.data.side); setExpEdit(r.data); setExpOpen(true);
  }
  async function editTruck(id: string) {
    const r = await supabase.from("deal_trucks").select("*").eq("id", id).single();
    if (r.error) { toast.error(r.error.message); return; }
    setTruckEdit(r.data); setTruckOpen(true);
  }
  async function removeRow(table: "deal_trucks" | "deal_expenses", id: string, what: string) {
    if (!window.confirm(`Remove this ${what}? Its accounting entry will be reversed.`)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success(`${labelize(what)} removed`); refresh();
  }
  async function setStatus(patch: Database["public"]["Tables"]["deals"]["Update"], msg: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    const { error } = await supabase.from("deals").update(patch).eq("id", dealId);
    if (error) { toast.error(error.message); return; }
    toast.success(msg); refresh();
  }

  const expenseList = (side: Side, title: string) => {
    const rows = ex.filter((e) => e.side === side);
    return (
      <Section title={title} actions={!locked && <Button size="sm" variant="outline" onClick={() => addExpense(side)}><Plus className="h-4 w-4" />Add expense</Button>}>
        {rows.length === 0 ? <Empty>No expenses recorded here.</Empty> : (
          <div className="overflow-x-auto"><Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Paid to</TableHead><TableHead>Borne by</TableHead><TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
            <TableBody>{rows.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="whitespace-nowrap">{fmtDate(e.expense_date)}</TableCell><TableCell>{e.category_name}</TableCell>
                <TableCell>{e.payee_name ?? "—"}</TableCell><TableCell>{paidByLabel(e.paid_by)}{e.payer !== e.paid_by && <span className="block text-xs text-muted-foreground">paid by {paidByLabel(e.payer)}</span>}</TableCell><TableCell>{e.description}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(e.taxable)}</TableCell><TableCell className="text-right tabular-nums">{inr(e.tax)}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(e.total)}</TableCell>
                <TableCell className="no-print whitespace-nowrap text-right">{e.id && <Button size="sm" variant="ghost" onClick={() => setProof({ title: `Proof · ${e.category_name ?? "Expense"} ${inr(e.total)}`, link: { expense_id: e.id ?? "", deal_id: dealId } })}><Paperclip className="h-4 w-4" />Proof</Button>}{!locked && e.id && <>
                  <Button size="icon" variant="ghost" aria-label="Edit expense" onClick={() => void editExpense(e.id ?? "")}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remove expense" onClick={() => void removeRow("deal_expenses", e.id ?? "", "expense")}><Trash2 className="h-4 w-4" /></Button>
                </>}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table></div>
        )}
      </Section>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{d.deal_no}</h2><StatusBadge s={d.status} /><StatusBadge s={d.payment_status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{d.commodity_name} · {d.supplier_name} → {d.buyer_name} · {fmtDate(d.deal_date)}</p>
          {(d.loading_location || d.delivery_location) && <p className="text-xs text-muted-foreground">{d.loading_location ?? "—"} to {d.delivery_location ?? "—"}</p>}
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          {d.status === "draft" && <Button size="sm" onClick={() => void setStatus({ status: "confirmed" }, "Deal confirmed")}>Confirm deal</Button>}
          {!locked && d.status !== "completed" && d.status !== "draft" && (
            <Button size="sm" variant="outline" onClick={() => void setStatus({ status: "completed", is_finalized: true }, "Deal marked completed", "Mark this deal as completed? Its profit becomes final.")}>Mark completed</Button>
          )}
          {!locked && <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit</Button>}
          <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
          {!locked && <Button size="sm" variant="ghost" className="text-loss" onClick={() => void setStatus({ status: "cancelled" }, "Deal cancelled", "Cancel this deal? All its accounting entries will be reversed.")}>Cancel deal</Button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Loaded quantity" value={quantityLabel(d.loaded_quantity, d.quantity_unit)} hint={`${n(d.truck_count)} truck(s)`} />
        <StatCard label="Delivered quantity" value={quantityLabel(d.delivered_quantity, d.quantity_unit)} hint={`${n(d.delivered_trucks)} of ${n(d.truck_count)} delivered`} />
        <StatCard label="Shortage" value={quantityLabel(d.shortage_quantity, d.quantity_unit)} hint={weightBased ? `${num(d.shortage_pct)}% of loaded` : "Loaded quantity less delivered quantity"} tone={n(d.shortage_quantity) > 0 ? "bad" : "neutral"} />
        <StatCard label={d.is_final ? "Net profit (final)" : "Net profit (estimate)"} value={inr(d.net_profit)} hint={`${num(d.margin_pct, 2)}% margin`} tone={n(d.net_profit) >= 0 ? "good" : "bad"} />
      </div>

      <DealBreakdown d={d} trucks={tr} expenses={ex} />

      <Tabs value={active} onValueChange={(v) => void nav({ to: ".", search: { tab: v }, replace: true })}>
        <TabsList className="no-print">
          <TabsTrigger value="supplier">Supplier</TabsTrigger><TabsTrigger value="buyer">Buyer</TabsTrigger>
          <TabsTrigger value="transport">Transportation</TabsTrigger><TabsTrigger value="ledger">Deal Ledger</TabsTrigger>
        </TabsList>

        <TabsContent value="supplier" forceMount className="deal-print-tab space-y-4">
          <PartySide d={d} side="supplier" locked={locked} onRateSaved={refresh} onPay={() => pay({ type: "supplier_payment", partyId: d.supplier_id ?? "", dealId, amount: Math.max(n(d.supplier_balance), 0) })} />
          <DealParametersPanel dealId={dealId} commodityId={d.commodity_id ?? ""} side="supplier" locked={locked} />
          <Section title="Loading quantities (purchase)" actions={!locked && <Button size="sm" variant="outline" onClick={() => void nav({ to: ".", search: { tab: "transport" }, replace: true })}><Plus className="h-4 w-4" />Add truck</Button>}>
            {tr.length === 0 ? <Empty>Add a truck in the Transportation tab, then enter its loading quantity here.</Empty> : (
              <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>Vehicle</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Quantity ({unit.short})</TableHead><TableHead className="text-right">{weightBased ? "kg" : "Unit"}</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
                <TableBody>{tr.map((t) => { const rawQty = weightBased ? t.supplier_net_kg : t.supplier_quantity; const v = weightBased ? fromStoredQuantity(n(rawQty), d.quantity_unit ?? "quintal") : rawQty; const has = v != null && n(v) > 0; return (
                  <TableRow key={t.id}><TableCell className="font-medium">{t.vehicle_no}</TableCell><TableCell>{fmtDate(t.loading_date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{has ? num(v) : "—"}</TableCell><TableCell className="text-right tabular-nums">{has ? (weightBased ? num(rawQty) : unit.short) : "—"}</TableCell>
                    <TableCell className="no-print text-right">{!locked && t.id && <Button size="sm" variant={has ? "ghost" : "default"} onClick={() => setWeigh({ mode: "loading", truck: { id: t.id ?? "", vehicle_no: t.vehicle_no ?? "", supplier_net_kg: t.supplier_net_kg, buyer_net_kg: t.buyer_net_kg, supplier_quantity: t.supplier_quantity, buyer_quantity: t.buyer_quantity, loading_date: t.loading_date, delivery_date: t.delivery_date } })}>{has ? "Edit quantity" : "Enter quantity"}</Button>}</TableCell></TableRow>
                ); })}</TableBody>
              </Table></div>
            )}
          </Section>
          {expenseList("supplier", "Supplier-side expenses")}
          <Section title="Supplier ledger for this deal"><LedgerTable rows={led.filter((l) => l.party_id === d.supplier_id)} running opening={0} /></Section>
        </TabsContent>

        <TabsContent value="buyer" forceMount className="deal-print-tab space-y-4">
          <PartySide d={d} side="buyer" locked={locked} onRateSaved={refresh} onPay={() => pay({ type: "buyer_receipt", partyId: d.buyer_id ?? "", dealId, amount: Math.max(n(d.buyer_balance), 0) })} />
          <DealParametersPanel dealId={dealId} commodityId={d.commodity_id ?? ""} side="buyer" locked={locked} />
          <Section title="Unloading quantities (sale)" actions={!locked && <Button size="sm" variant="outline" onClick={() => void nav({ to: ".", search: { tab: "transport" }, replace: true })}><Plus className="h-4 w-4" />Add truck</Button>}>
            {tr.length === 0 ? <Empty>Add a truck in the Transportation tab, then enter its unloading quantity here.</Empty> : (
              <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>Vehicle</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Quantity ({unit.short})</TableHead><TableHead className="text-right">{weightBased ? "kg" : "Unit"}</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
                <TableBody>{tr.map((t) => { const rawQty = weightBased ? t.buyer_net_kg : t.buyer_quantity; const v = weightBased ? fromStoredQuantity(n(rawQty), d.quantity_unit ?? "quintal") : rawQty; const has = v != null && n(v) > 0; return (
                  <TableRow key={t.id}><TableCell className="font-medium">{t.vehicle_no}</TableCell><TableCell>{fmtDate(t.delivery_date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{has ? num(v) : "—"}</TableCell><TableCell className="text-right tabular-nums">{has ? (weightBased ? num(rawQty) : unit.short) : "—"}</TableCell>
                    <TableCell className="no-print text-right">{!locked && t.id && <Button size="sm" variant={has ? "ghost" : "default"} onClick={() => setWeigh({ mode: "unloading", truck: { id: t.id ?? "", vehicle_no: t.vehicle_no ?? "", supplier_net_kg: t.supplier_net_kg, buyer_net_kg: t.buyer_net_kg, supplier_quantity: t.supplier_quantity, buyer_quantity: t.buyer_quantity, loading_date: t.loading_date, delivery_date: t.delivery_date } })}>{has ? "Edit quantity" : "Enter quantity"}</Button>}</TableCell></TableRow>
                ); })}</TableBody>
              </Table></div>
            )}
          </Section>
          {expenseList("buyer", "Buyer-side expenses")}
          <Section title="Buyer ledger for this deal"><LedgerTable rows={led.filter((l) => l.party_id === d.buyer_id)} running opening={0} /></Section>
        </TabsContent>

        <TabsContent value="transport" forceMount className="deal-print-tab space-y-4">
          <Section title="Trucks" actions={!locked && <Button size="sm" onClick={() => { setTruckEdit(null); setTruckOpen(true); }}><Plus className="h-4 w-4" />Add truck</Button>}>
            {tr.length === 0 ? <Empty>No trucks yet. Add a truck with its vehicle and freight details.</Empty> : (
              <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>Vehicle</TableHead><TableHead>Transporter</TableHead><TableHead>Status</TableHead>
                  <TableHead className="text-right">Loaded ({unit.short})</TableHead><TableHead className="text-right">Delivered ({unit.short})</TableHead><TableHead className="text-right">Shortage</TableHead>
                  <TableHead className="text-right">Charge</TableHead><TableHead>Borne by</TableHead>
                  <TableHead className="text-right">Freight</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Due</TableHead><TableHead className="no-print" /></TableRow></TableHeader>
                <TableBody>
                  {tr.map((t) => { const due = (t.payer ?? "us") === "us" ? n(t.freight_amount) - n(t.freight_paid) : 0; return (
                    <TableRow key={t.id}>
                      <TableCell><div className="font-medium">{t.vehicle_no}</div><div className="text-xs text-muted-foreground">{t.lr_no ? `LR ${t.lr_no} · ` : ""}{fmtDate(t.loading_date)}</div></TableCell>
                      <TableCell>{t.transporter_name ?? "—"}</TableCell><TableCell><StatusBadge s={t.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{num(weightBased ? fromStoredQuantity(n(t.supplier_net_kg), d.quantity_unit ?? "quintal") : t.supplier_quantity)}</TableCell>
                      <TableCell className="text-right tabular-nums">{(weightBased ? t.buyer_net_kg : t.buyer_quantity) == null ? "—" : num(weightBased ? fromStoredQuantity(n(t.buyer_net_kg), d.quantity_unit ?? "quintal") : t.buyer_quantity)}</TableCell>
                      <TableCell className="text-right tabular-nums">{weightBased ? (t.shortage_kg == null ? "—" : `${num(t.shortage_kg)} kg (${num(t.shortage_pct)}%)`) : (t.shortage_quantity == null ? "—" : quantityLabel(t.shortage_quantity, d.quantity_unit))}</TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">{t.freight_rate == null ? "Direct amount" : <><div>{inr(t.freight_rate)} / {unitInfo(t.freight_rate_unit).short}</div><div className="text-xs font-normal text-muted-foreground">{quantityLabel(fromStoredQuantity(n(t.freight_qty_kg ?? t.buyer_net_kg), d.quantity_unit ?? "quintal"), d.quantity_unit)}</div></>}</TableCell>
                      <TableCell>{paidByLabel(t.paid_by)}{t.payer !== t.paid_by && <span className="block text-xs text-muted-foreground">paid by {paidByLabel(t.payer)}</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(t.freight_amount)}</TableCell><TableCell className="text-right tabular-nums">{inr(t.freight_paid)}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(due)}</TableCell>
                      <TableCell className="no-print whitespace-nowrap text-right">{!locked && t.id && <>
                        {t.transporter_id && due > 0 && <Button size="sm" variant="outline" onClick={() => pay({ type: "transporter_payment", partyId: t.transporter_id ?? "", dealId, truckId: t.id ?? "", amount: due })}>Pay</Button>}
                        <Button size="icon" variant="ghost" aria-label={`Edit truck ${t.vehicle_no}`} onClick={() => void editTruck(t.id ?? "")}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label={`Remove truck ${t.vehicle_no}`} onClick={() => void removeRow("deal_trucks", t.id ?? "", "truck")}><Trash2 className="h-4 w-4" /></Button>
                      </>}</TableCell>
                    </TableRow>
                  ); })}
                  <TableRow className="font-semibold"><TableCell colSpan={3}>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{num(d.loaded_quantity)}</TableCell><TableCell className="text-right tabular-nums">{num(d.delivered_quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{quantityLabel(d.shortage_quantity, d.quantity_unit)}</TableCell><TableCell /><TableCell /><TableCell className="text-right tabular-nums">{inr(d.freight_total)}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(d.transport_paid)}</TableCell><TableCell className="text-right tabular-nums">{inr(d.transport_balance)}</TableCell><TableCell className="no-print" /></TableRow>
                </TableBody>
              </Table></div>
            )}
          </Section>
          {expenseList("transport", "Other transport expenses")}
        </TabsContent>

        <TabsContent value="ledger" forceMount className="deal-print-tab space-y-4">
          <Section title="Deal ledger"><LedgerTable rows={led} showParty /></Section>
          {expenseList("other", "Other expenses")}
          <AdjustmentsList dealId={dealId} locked={locked} />
          <SettlementsList dealId={dealId} locked={locked} preset={{ ...(d.buyer_id ? { fromPartyId: d.buyer_id } : {}), ...(d.supplier_id ? { toPartyId: d.supplier_id } : {}), fromDealId: dealId, toDealId: dealId }} />
          <div className="no-print"><DocumentsPanel link={{ deal_id: dealId }} trucks={tr.map((t) => ({ id: t.id, vehicle_no: t.vehicle_no }))} /></div>
        </TabsContent>
      </Tabs>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>Edit {d.deal_no}</DialogTitle></DialogHeader>
          {raw.data ? <DealForm deal={raw.data} onCancel={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); refresh(); }} /> : <p className="text-sm text-muted-foreground">Loading…</p>}
        </DialogContent>
      </Dialog>
      <TruckDialog open={truckOpen} onOpenChange={setTruckOpen} dealId={dealId} truck={truckEdit} rateUnit={rateUnit.data ?? "quintal"} quantityUnit={d.quantity_unit ?? "quintal"} onSaved={refresh} />
      <ExpenseDialog open={expOpen} onOpenChange={setExpOpen} dealId={dealId} side={expSide} expense={expEdit} onSaved={refresh} />
      <Dialog open={!!proof} onOpenChange={(o) => { if (!o) setProof(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{proof?.title}</DialogTitle></DialogHeader>
          {proof && <DocumentsPanel link={proof.link} />}
        </DialogContent>
      </Dialog>
      <WeightDialog open={!!weigh} onOpenChange={(o) => { if (!o) setWeigh(null); }} mode={weigh?.mode ?? "loading"} truck={weigh?.truck ?? null} quantityUnit={d.quantity_unit ?? "quintal"} onSaved={refresh} />
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} preset={preset} />
    </div>
  );
}

function PartySide({ d, side, locked, onRateSaved, onPay }: { d: DealSummary; side: "supplier" | "buyer"; locked: boolean; onRateSaved: () => void; onPay: () => void }) {
  const s = side === "supplier";
  const rate = s ? d.purchase_rate : d.selling_rate;
  const weightBased = isWeightUnit(d.quantity_unit);
  const unit = weightBased ? unitInfo(s ? d.purchase_rate_unit : d.selling_rate_unit).singular : unitInfo(d.quantity_unit).singular;
  const balance = n(s ? d.supplier_balance : d.buyer_balance);
  const gstOn = s ? d.p_gst_applicable : d.s_gst_applicable;
  return (
    <Section title={s ? "Purchase from supplier" : "Sale to buyer"}
      actions={!locked && <Button size="sm" onClick={onPay}>{s ? "Pay supplier" : "Receive from buyer"}</Button>}>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Field label={s ? "Supplier" : "Buyer"}><Link to="/parties/$partyId" params={{ partyId: (s ? d.supplier_id : d.buyer_id) ?? "" }} className="text-primary">{s ? d.supplier_name : d.buyer_name}</Link></Field>
        <Field label="Rate (editable)"><RateEditor dealId={d.id ?? ""} side={side} value={n(rate)} unit={unit} locked={locked} onSaved={onRateSaved} />{weightBased && <div className="mt-1 text-xs font-normal text-muted-foreground">{inr(s ? d.purchase_rate_qtl : d.selling_rate_qtl)}/Qtl · {inr(s ? d.purchase_rate_mt : d.selling_rate_mt)}/MT</div>}</Field>
        <Field label={s ? "Quantity (supplier net)" : "Quantity (buyer net)"}>{quantityLabel(s ? d.loaded_quantity : d.delivered_quantity, d.quantity_unit)}{weightBased && <div className="text-xs font-normal text-muted-foreground">{kg(s ? d.loaded_kg : d.delivered_kg)}</div>}</Field>
        <Field label={s ? "Purchase amount" : "Sales amount"}>{inr(s ? d.purchase_amount : d.sales_amount)}</Field>
        <Field label="GST">{gstOn ? `${inr(s ? d.purchase_tax : d.sales_tax)} (${num(s ? d.p_gst_pct : d.s_gst_pct, 2)}%)` : "Not applicable"}</Field>
        <Field label={s ? "Total payable" : "Total receivable"}>{inr(s ? d.purchase_total : d.sales_total)}</Field>
        <Field label={s ? "Paid so far" : "Received so far"}>{inr(s ? d.supplier_paid : d.buyer_received)}</Field>
        <Field label={s ? "Charges deducted" : "Charges added to bill"}>{inr(s ? d.supplier_recovery : d.buyer_recovery)}</Field>
        <Field label="Balance due"><span className={balance > 0.005 ? (s ? "text-loss" : "text-success") : undefined}>{inr(balance)}</span></Field>
        <Field label="Invoice">{(s ? d.p_invoice_no : d.s_invoice_no) ?? "—"}{(s ? d.p_invoice_date : d.s_invoice_date) ? ` · ${fmtDate(s ? d.p_invoice_date : d.s_invoice_date)}` : ""}</Field>
        <Field label="Payment terms">{(s ? d.supplier_payment_terms : d.buyer_payment_terms) ?? "—"}</Field>
      </div>
    </Section>
  );
}

function RateEditor({ dealId, side, value, unit, locked, onSaved }: {
  dealId: string; side: "supplier" | "buyer"; value: number; unit: string; locked: boolean; onSaved: () => void;
}) {
  const [rate, setRate] = useState(String(value));
  const [busy, setBusy] = useState(false);
  useEffect(() => setRate(String(value)), [value]);
  const label = side === "supplier" ? "Purchase rate" : "Sale rate";

  async function save() {
    const parsed = Number(rate);
    if (!Number.isFinite(parsed) || parsed <= 0) { toast.error("Enter a rate greater than zero"); return; }
    setBusy(true);
    const patch: Database["public"]["Tables"]["deals"]["Update"] = side === "supplier" ? { purchase_rate: parsed } : { selling_rate: parsed };
    const { error } = await supabase.from("deals").update(patch).eq("id", dealId);
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${label} updated; amounts and balances recalculated`);
    onSaved();
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Input aria-label={label} type="number" min={0.01} step="0.01" className="h-9 w-24" value={rate} disabled={locked || busy}
        onChange={(e) => setRate(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} />
      <span className="text-sm text-muted-foreground">/ {unit}</span>
      {!locked && <Button size="sm" variant="outline" className="px-2" disabled={busy} onClick={() => void save()}>Save</Button>}
    </div>
  );
}
