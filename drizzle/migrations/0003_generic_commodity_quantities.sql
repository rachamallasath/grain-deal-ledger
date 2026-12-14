-- Generic quantities are separate from kilograms; existing weight transactions keep their original calculation.
alter table public.commodities drop constraint commodities_quantity_unit_check;
alter table public.commodities add constraint commodities_quantity_unit_check check(quantity_unit in ('kg','quintal','mt','piece','bag','litre'));
alter table public.deals add column quantity_unit text not null default 'quintal' check(quantity_unit in ('kg','quintal','mt','piece','bag','litre')),
 add column expected_quantity numeric(18,3) check(expected_quantity>=0);
alter table public.deal_trucks add column supplier_quantity numeric(18,3) check(supplier_quantity>=0),
 add column buyer_quantity numeric(18,3) check(buyer_quantity>=0);
comment on column public.deals.quantity_unit is 'Snapshot of commodity measuring unit; rate_unit enums apply only to weight-based deals.';
comment on column public.deal_trucks.supplier_quantity is 'Non-weight purchase quantity in deal quantity_unit; never kilograms.';
comment on column public.deal_trucks.buyer_quantity is 'Non-weight sale quantity in deal quantity_unit; never kilograms.';
create or replace function public.weight_unit(_unit text) returns boolean language sql immutable as $$ select _unit in ('kg','quintal','mt') $$;
create or replace function public.quantity_scale(_unit text) returns numeric language sql immutable as $$ select case _unit when 'quintal' then 100 when 'mt' then 1000 else 1 end $$;
create or replace function public.deal_quantity(_deal uuid,_side text,_paired boolean default false) returns numeric language sql stable set search_path=public as $$
 select coalesce(sum(case when weight_unit(d.quantity_unit) then (case _side when 'supplier' then t.supplier_net_kg else t.buyer_net_kg end)/quantity_scale(d.quantity_unit)
 else case _side when 'supplier' then t.supplier_quantity else t.buyer_quantity end end),0)
 from deals d join deal_trucks t on t.deal_id=d.id where d.id=_deal and t.status<>'cancelled'
 and (not _paired or (case when weight_unit(d.quantity_unit) then t.buyer_net_kg else t.buyer_quantity end) is not null)
$$;
create or replace function public.deal_trade_amount(_deal uuid,_side text) returns numeric language sql stable set search_path=public as $$
 select round(case when weight_unit(d.quantity_unit) then
   coalesce((select sum(case _side when 'supplier' then t.supplier_net_kg else t.buyer_net_kg end) from deal_trucks t where t.deal_id=d.id and t.status<>'cancelled'),0)
     * rate_per_kg(case _side when 'supplier' then d.purchase_rate else d.selling_rate end,case _side when 'supplier' then d.purchase_rate_unit else d.selling_rate_unit end)
 else deal_quantity(d.id,_side) * case _side when 'supplier' then d.purchase_rate else d.selling_rate end end,2)
 from deals d where d.id=_deal
$$;
create or replace function public.guard_deal_quantity_unit() returns trigger language plpgsql set search_path=public as $$
begin
 if TG_OP='INSERT' then select quantity_unit into new.quantity_unit from commodities where id=new.commodity_id;
 elsif new.quantity_unit is distinct from old.quantity_unit and exists(select 1 from deal_trucks where deal_id=old.id) then raise exception 'The measuring unit cannot change after quantities or trucks are recorded';
 end if;
 return new;
end $$;
create trigger deal_quantity_unit_guard before insert or update on public.deals for each row execute function public.guard_deal_quantity_unit();
create or replace function public.guard_truck_quantity() returns trigger language plpgsql set search_path=public as $$
declare u text;
begin
 select quantity_unit into u from deals where id=new.deal_id;
 if not weight_unit(u) and (new.supplier_net_kg<>0 or coalesce(new.buyer_net_kg,0)<>0 or new.freight_rate is not null) then
   raise exception 'Use quantity fields and a direct freight amount for non-weight commodities';
 end if;
 if weight_unit(u) and (new.supplier_quantity is not null or new.buyer_quantity is not null) then raise exception 'Weight commodities must use kilogram fields'; end if;
 return new;
end $$;
create trigger trucks_quantity_guard before insert or update on public.deal_trucks for each row execute function public.guard_truck_quantity();
revoke execute on function public.guard_deal_quantity_unit(),public.guard_truck_quantity() from public,anon;
revoke execute on function public.weight_unit(text),public.quantity_scale(text),public.deal_quantity(uuid,text,boolean),public.deal_trade_amount(uuid,text) from public,anon;
grant execute on function public.weight_unit(text),public.quantity_scale(text),public.deal_quantity(uuid,text,boolean),public.deal_trade_amount(uuid,text) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.sync_deal_postings(_deal_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d record; kg numeric; amt numeric; g record; t record; x record; active boolean; party_acct uuid; lines jsonb;
begin
  select * into d from deals where id = _deal_id;
  if d is null then
    for x in select id from journal_entries where deal_id = _deal_id and not is_reversal and reversed_by_id is null loop
      perform reverse_entry(x.id, 'deal removed');
    end loop;
    return;
  end if;
  active := d.status not in ('draft','cancelled');

  select coalesce(sum(supplier_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled';
  amt := deal_trade_amount(d.id,'supplier');
  select * into g from gst_split(amt, d.p_gst_applicable, d.p_gst_pct, d.p_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('PURCHASE'), 'debit', g.taxable, 'credit', 0),
    jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0),
    jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)) else '[]'::jsonb end;
  perform sync_entry('purchase', d.id, coalesce(d.purchase_date, d.deal_date), d.id, null,
    'Purchase ' || d.deal_no || ' – ' || case when weight_unit(d.quantity_unit) then round(kg/quantity_scale(d.purchase_rate_unit::text),3) || ' ' || d.purchase_rate_unit else deal_quantity(d.id,'supplier') || ' ' || d.quantity_unit end || ' × ' || d.purchase_rate, lines);

  select coalesce(sum(buyer_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled' and buyer_net_kg is not null;
  amt := deal_trade_amount(d.id,'buyer');
  select * into g from gst_split(amt, d.s_gst_applicable, d.s_gst_pct, d.s_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0),
    jsonb_build_object('account', acct('SALES'), 'debit', 0, 'credit', g.taxable),
    jsonb_build_object('account', acct('GST_OUT'), 'debit', 0, 'credit', g.tax)) else '[]'::jsonb end;
  perform sync_entry('sale', d.id, coalesce(d.delivery_date, d.deal_date), d.id, null,
    'Sale ' || d.deal_no || ' – ' || case when weight_unit(d.quantity_unit) then round(kg/quantity_scale(d.selling_rate_unit::text),3) || ' ' || d.selling_rate_unit else deal_quantity(d.id,'buyer') || ' ' || d.quantity_unit end || ' × ' || d.selling_rate, lines);

  -- Freight remains payable to the transporter. Seller/buyer responsibility is recovered from that party instead of charged to profit.
  for t in select * from deal_trucks where deal_id = d.id loop
    lines := case when active and t.status <> 'cancelled' and t.freight_amount > 0 and not (t.paid_by = t.payer and t.payer <> 'us') then
      jsonb_build_array(
        case t.paid_by
          when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', t.freight_amount, 'credit', 0)
          when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', t.freight_amount, 'credit', 0)
          else jsonb_build_object('account', acct('FREIGHT'), 'debit', t.freight_amount, 'credit', 0) end,
        case t.payer
          when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', t.freight_amount)
          when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', 0, 'credit', t.freight_amount)
          else jsonb_build_object('account', case when t.transporter_id is null then acct('EXP_PAYABLE') else acct('AP') end,
            'party', t.transporter_id, 'debit', 0, 'credit', t.freight_amount) end)
      else '[]'::jsonb end;
    perform sync_entry('freight', t.id, coalesce(t.loading_date, d.deal_date), d.id, null,
      'Freight ' || t.vehicle_no || ' (' || d.deal_no || ')' || public.cost_note(t.paid_by, t.payer), lines);
  end loop;

  -- Other charges follow the same responsibility rule; GST input is claimed only for our own expenses.
  for x in select e.*, c.name as cat from deal_expenses e join expense_categories c on c.id = e.category_id where e.deal_id = d.id loop
    select * into g from gst_split(x.amount, x.gst_applicable, x.gst_pct, x.tax_inclusive);
    party_acct := case when x.payee_party_id is null then acct('EXP_PAYABLE') else acct('AP') end;
    lines := case when active and not (x.paid_by = x.payer and x.payer <> 'us') then
      (case x.paid_by
        when 'supplier' then jsonb_build_array(jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', g.taxable + g.tax, 'credit', 0))
        when 'buyer' then jsonb_build_array(jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0))
        else jsonb_build_array(
          jsonb_build_object('account', case when x.side = 'transport' then acct('FREIGHT') else acct('DIRECT_EXP') end, 'debit', g.taxable, 'credit', 0),
          jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0)) end)
      || jsonb_build_array(case x.payer
        when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)
        when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', 0, 'credit', g.taxable + g.tax)
        else jsonb_build_object('account', party_acct, 'party', x.payee_party_id, 'debit', 0, 'credit', g.taxable + g.tax) end)
      else '[]'::jsonb end;
    perform sync_entry('expense', x.id, x.expense_date, d.id, null,
      x.cat || ' expense' || coalesce(' – ' || x.description, '') || ' (' || d.deal_no || ')' || public.cost_note(x.paid_by, x.payer), lines);
  end loop;
end $function$;
create or replace view public.deal_summary with (security_invoker = true) as
with tk as (
  select deal_id,
    count(*) filter (where status <> 'cancelled') as truck_count,
    count(*) filter (where status = 'delivered') as delivered_trucks,
    count(*) filter (where status = 'in_transit') as in_transit_trucks,
    coalesce(sum(supplier_net_kg) filter (where status <> 'cancelled'),0) as loaded_kg,
    coalesce(sum(buyer_net_kg) filter (where status <> 'cancelled'),0) as delivered_kg,
    coalesce(sum(supplier_net_kg - buyer_net_kg) filter (where status <> 'cancelled' and buyer_net_kg is not null),0) as shortage_kg,
    coalesce(sum(supplier_net_kg) filter (where status <> 'cancelled' and buyer_net_kg is not null),0) as loaded_kg_of_delivered,
    coalesce(sum(freight_amount) filter (where status <> 'cancelled'),0) as freight_total,
    coalesce(sum(freight_amount) filter (where status <> 'cancelled' and paid_by = 'supplier' and payer <> 'supplier'),0) - coalesce(sum(freight_amount) filter (where status <> 'cancelled' and payer = 'supplier' and paid_by <> 'supplier'),0) as supplier_freight_recovery,
    coalesce(sum(freight_amount) filter (where status <> 'cancelled' and paid_by = 'buyer' and payer <> 'buyer'),0) - coalesce(sum(freight_amount) filter (where status <> 'cancelled' and payer = 'buyer' and paid_by <> 'buyer'),0) as buyer_freight_recovery,
    coalesce(sum(freight_amount) filter (where status <> 'cancelled' and payer = 'us'),0) as freight_we_owe
  from public.deal_trucks group by deal_id
), ex as (
  select e.deal_id,
    coalesce(sum(g.taxable) filter (where e.side = 'supplier' and e.paid_by = 'us'),0) as loading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'buyer' and e.paid_by = 'us'),0) as unloading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'transport' and e.paid_by = 'us'),0) as transport_exp_other,
    coalesce(sum(g.taxable) filter (where e.side = 'other' and e.paid_by = 'us'),0) as other_exp,
    coalesce(sum(g.taxable + g.tax) filter (where e.payer = 'us'),0) as expense_payable,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'supplier'),0) as supplier_side_exp_total,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'buyer'),0) as buyer_side_exp_total,
    coalesce(sum(g.taxable + g.tax) filter (where e.paid_by = 'supplier' and e.payer <> 'supplier'),0) - coalesce(sum(g.taxable + g.tax) filter (where e.payer = 'supplier' and e.paid_by <> 'supplier'),0) as supplier_expense_recovery,
    coalesce(sum(g.taxable + g.tax) filter (where e.paid_by = 'buyer' and e.payer <> 'buyer'),0) - coalesce(sum(g.taxable + g.tax) filter (where e.payer = 'buyer' and e.paid_by <> 'buyer'),0) as buyer_expense_recovery
  from public.deal_expenses e cross join lateral public.gst_split(e.amount, e.gst_applicable, e.gst_pct, e.tax_inclusive) g
  group by e.deal_id
), al as (
  select a.deal_id,
    coalesce(sum(a.amount) filter (where p.payment_type = 'supplier_payment'),0) as supplier_paid,
    coalesce(sum(a.amount) filter (where p.payment_type = 'buyer_receipt'),0) as buyer_received,
    coalesce(sum(a.amount) filter (where p.payment_type = 'transporter_payment'),0) as transport_paid,
    coalesce(sum(a.amount) filter (where p.payment_type = 'other_payment'),0) as other_paid
  from public.payment_allocations a join public.payments p on p.id = a.payment_id and p.status = 'posted'
  group by a.deal_id
), base as (
  select d.id, d.deal_no, d.deal_date, d.commodity_id, d.supplier_id, d.buyer_id, d.purchase_rate, d.purchase_rate_unit, d.selling_rate, d.selling_rate_unit, d.loading_location, d.delivery_location, d.expected_qty_kg, d.expected_delivery_date, d.purchase_date, d.delivery_date, d.supplier_payment_terms, d.buyer_payment_terms, d.remarks, d.status, d.is_finalized, d.p_gst_applicable, d.p_gst_pct, d.p_gst_type, d.p_tax_inclusive, d.p_hsn, d.p_invoice_no, d.p_invoice_date, d.s_gst_applicable, d.s_gst_pct, d.s_gst_type, d.s_tax_inclusive, d.s_hsn, d.s_invoice_no, d.s_invoice_date, d.is_sample, d.created_by, d.created_at, d.updated_at,
    c.name as commodity_name, s.name as supplier_name, b.name as buyer_name,
    public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit) * 100 as purchase_rate_qtl,
    public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit) * 1000 as purchase_rate_mt,
    public.rate_per_kg(d.selling_rate, d.selling_rate_unit) * 100 as selling_rate_qtl,
    public.rate_per_kg(d.selling_rate, d.selling_rate_unit) * 1000 as selling_rate_mt,
    coalesce(tk.truck_count,0) as truck_count, coalesce(tk.delivered_trucks,0) as delivered_trucks,
    coalesce(tk.in_transit_trucks,0) as in_transit_trucks,
    coalesce(tk.loaded_kg,0) as loaded_kg, coalesce(tk.delivered_kg,0) as delivered_kg,
    coalesce(tk.shortage_kg,0) as shortage_kg,
    case when coalesce(tk.loaded_kg_of_delivered,0) = 0 then 0 else round(tk.shortage_kg / tk.loaded_kg_of_delivered * 100, 3) end as shortage_pct,
    coalesce(tk.freight_total,0) as freight_total,
    deal_trade_amount(d.id,'supplier') as purchase_gross,
    deal_trade_amount(d.id,'buyer') as sales_gross,
    coalesce(ex.loading_exp,0) as loading_exp, coalesce(ex.unloading_exp,0) as unloading_exp,
    coalesce(ex.transport_exp_other,0) as transport_exp_other, coalesce(ex.other_exp,0) as other_exp,
    coalesce(ex.expense_payable,0) as expense_payable,
    coalesce(al.supplier_paid,0) as supplier_paid, coalesce(al.buyer_received,0) as buyer_received,
    coalesce(al.transport_paid,0) + coalesce((select sum(ss.amount) from party_settlements ss where ss.to_deal_id=d.id and ss.to_truck_id is not null and ss.status='posted'),0) - coalesce((select sum(ss.amount) from party_settlements ss where ss.from_deal_id=d.id and ss.from_truck_id is not null and ss.status='posted'),0) as transport_paid, coalesce(al.other_paid,0) as other_paid
  from public.deals d
  join public.commodities c on c.id = d.commodity_id
  join public.parties s on s.id = d.supplier_id
  join public.parties b on b.id = d.buyer_id
  left join tk on tk.deal_id = d.id left join ex on ex.deal_id = d.id left join al on al.deal_id = d.id
), calc as (
  select base.*,
    pg.taxable as purchase_amount, pg.tax as purchase_tax, pg.taxable + pg.tax as purchase_total,
    sg.taxable as sales_amount, sg.tax as sales_tax, sg.taxable + sg.tax as sales_total,
    coalesce((select sum(t.freight_amount) from public.deal_trucks t
      where t.deal_id = base.id and t.status <> 'cancelled' and t.paid_by = 'us'),0) + base.transport_exp_other as transport_exp
  from base
  cross join lateral public.gst_split(base.purchase_gross, base.p_gst_applicable, base.p_gst_pct, base.p_tax_inclusive) pg
  cross join lateral public.gst_split(base.sales_gross, base.s_gst_applicable, base.s_gst_pct, base.s_tax_inclusive) sg
), adj as (
  select a.deal_id,
    sum(case a.treatment when 'debit' then a.amount else -a.amount end) as net,
    coalesce(sum(case a.treatment when 'debit' then a.amount else -a.amount end) filter (where a.party_id = dd.supplier_id),0) as sup,
    coalesce(sum(case a.treatment when 'debit' then a.amount else -a.amount end) filter (where a.party_id = dd.buyer_id and a.party_id <> dd.supplier_id),0) as buy
  from public.adjustments a join public.deals dd on dd.id = a.deal_id
  where a.status = 'posted' group by a.deal_id
), rec as (
  select d.id as deal_id,
    coalesce(tk.supplier_freight_recovery,0) + coalesce(ex.supplier_expense_recovery,0) as supplier_recovery,
    coalesce(tk.buyer_freight_recovery,0) + coalesce(ex.buyer_expense_recovery,0) as buyer_recovery,
    coalesce(tk.freight_we_owe,0) as freight_we_owe
  from public.deals d
  left join tk on tk.deal_id = d.id
  left join ex on ex.deal_id = d.id
), st as (
  select dd.id as deal_id,
    coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.to_deal_id = dd.id and s.to_party_id = dd.supplier_id and s.to_truck_id is null),0)
      - coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.from_deal_id = dd.id and s.from_party_id = dd.supplier_id and s.from_truck_id is null),0) as to_supplier,
    coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.from_deal_id = dd.id and s.from_party_id = dd.buyer_id and s.from_truck_id is null and dd.buyer_id <> dd.supplier_id),0)
      - coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.to_deal_id = dd.id and s.to_party_id = dd.buyer_id and s.to_truck_id is null and dd.buyer_id <> dd.supplier_id),0) as from_buyer
  from public.deals dd
)
select calc.*,
  sales_amount - purchase_amount as gross_margin,
  sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0) as net_profit,
  case when delivered_kg > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / (delivered_kg/100), 2) end as profit_per_qtl,
  case when sales_amount > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / sales_amount * 100, 2) end as margin_pct,
  round(case when weight_unit(meta.quantity_unit) then coalesce(expected_qty_kg,0) * (public.rate_per_kg(selling_rate, selling_rate_unit) - public.rate_per_kg(purchase_rate, purchase_rate_unit)) else coalesce(meta.expected_quantity,0)*(selling_rate-purchase_rate) end, 2)
    - loading_exp - unloading_exp - transport_exp - other_exp as estimated_profit,
  (truck_count > 0 and delivered_trucks = truck_count and status in ('delivered','completed')) as is_final,
  greatest(purchase_total - supplier_paid - coalesce(adj.sup,0) - coalesce(rec.supplier_recovery,0) - coalesce(st.to_supplier,0), 0) as supplier_balance,
  greatest(sales_total + coalesce(rec.buyer_recovery,0) - buyer_received + coalesce(adj.buy,0) - coalesce(st.from_buyer,0), 0) as buyer_balance,
  greatest(coalesce(rec.freight_we_owe,0) - transport_paid, 0) as transport_balance,
  case
    when status = 'cancelled' then 'unsettled'
    when (supplier_paid + buyer_received + transport_paid + other_paid) = 0 and coalesce(st.to_supplier,0) = 0 and coalesce(st.from_buyer,0) = 0 then 'unsettled'
    when supplier_paid + coalesce(adj.sup,0) + coalesce(rec.supplier_recovery,0) + coalesce(st.to_supplier,0) >= purchase_total
      and buyer_received - coalesce(adj.buy,0) + coalesce(st.from_buyer,0) >= sales_total + coalesce(rec.buyer_recovery,0)
      and transport_paid >= coalesce(rec.freight_we_owe,0) and (purchase_total + sales_total) > 0 then 'settled'
    else 'partially_settled' end as payment_status,
  coalesce(adj.net,0) as adjustment_net,
  coalesce(rec.supplier_recovery,0) as supplier_recovery,
  coalesce(rec.buyer_recovery,0) as buyer_recovery,
  coalesce(st.to_supplier,0) as supplier_settled_direct,
  coalesce(st.from_buyer,0) as buyer_settled_direct, meta.quantity_unit, meta.expected_quantity,
  deal_quantity(calc.id,'supplier') as loaded_quantity, deal_quantity(calc.id,'buyer') as delivered_quantity,
  deal_quantity(calc.id,'supplier',true)-deal_quantity(calc.id,'buyer') as shortage_quantity
from calc cross join lateral (select dd.quantity_unit,dd.expected_quantity from public.deals dd where dd.id=calc.id) meta
left join adj on adj.deal_id = calc.id
left join rec on rec.deal_id = calc.id
left join st on st.deal_id = calc.id;


create or replace view public.truck_summary with(security_invoker=true) as
select t.id,t.deal_id,t.vehicle_no,t.transporter_id,t.driver_name,t.driver_mobile,t.lr_no,t.loading_date,t.delivery_date,
 t.supplier_net_kg,t.buyer_net_kg,t.freight_amount,t.status,t.remarks,t.created_at,t.updated_at,t.freight_rate,t.freight_rate_unit,
 p.name as transporter_name,
 case when t.buyer_net_kg is null then null else t.supplier_net_kg-t.buyer_net_kg end as shortage_kg,
 case when t.buyer_net_kg is null or t.supplier_net_kg=0 then null else round((t.supplier_net_kg-t.buyer_net_kg)/t.supplier_net_kg*100,2) end as shortage_pct,
 coalesce((select sum(a.amount) from payment_allocations a join payments py on py.id=a.payment_id where a.truck_id=t.id and py.status='posted'),0)
 + coalesce((select sum(s.amount) from party_settlements s where s.to_truck_id=t.id and s.status='posted'),0)
 - coalesce((select sum(s.amount) from party_settlements s where s.from_truck_id=t.id and s.status='posted'),0) as freight_paid,
 t.freight_qty_kg,t.paid_by,t.payer,t.supplier_quantity,t.buyer_quantity,
 case when t.buyer_quantity is null then null else coalesce(t.supplier_quantity,0)-t.buyer_quantity end as shortage_quantity
from deal_trucks t left join parties p on p.id=t.transporter_id;
