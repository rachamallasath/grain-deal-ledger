alter table public.deal_trucks add column if not exists payer text not null default 'us' check (payer in ('supplier','buyer','us'));
alter table public.deal_expenses add column if not exists payer text not null default 'us' check (payer in ('supplier','buyer','us'));
comment on column public.deal_trucks.payer is 'Who actually paid the transporter; paid_by is who bears the cost';
comment on column public.deal_expenses.payer is 'Who actually paid the payee; paid_by is who bears the cost';

create or replace function public.sync_deal_postings(_deal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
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
  amt := round(kg * rate_per_kg(d.purchase_rate, d.purchase_rate_unit), 2);
  select * into g from gst_split(amt, d.p_gst_applicable, d.p_gst_pct, d.p_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('PURCHASE'), 'debit', g.taxable, 'credit', 0),
    jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0),
    jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)) else '[]'::jsonb end;
  perform sync_entry('purchase', d.id, coalesce(d.purchase_date, d.deal_date), d.id, null,
    'Purchase ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

  select coalesce(sum(buyer_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled' and buyer_net_kg is not null;
  amt := round(kg * rate_per_kg(d.selling_rate, d.selling_rate_unit), 2);
  select * into g from gst_split(amt, d.s_gst_applicable, d.s_gst_pct, d.s_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0),
    jsonb_build_object('account', acct('SALES'), 'debit', 0, 'credit', g.taxable),
    jsonb_build_object('account', acct('GST_OUT'), 'debit', 0, 'credit', g.tax)) else '[]'::jsonb end;
  perform sync_entry('sale', d.id, coalesce(d.delivery_date, d.deal_date), d.id, null,
    'Sale ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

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
      'Freight ' || t.vehicle_no || ' (' || d.deal_no || ')', lines);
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
      x.cat || ' expense' || coalesce(' – ' || x.description, '') || ' (' || d.deal_no || ')', lines);
  end loop;
end $$;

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
  select d.*,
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
    round(coalesce(tk.loaded_kg,0) * public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit), 2) as purchase_gross,
    round(coalesce(tk.delivered_kg,0) * public.rate_per_kg(d.selling_rate, d.selling_rate_unit), 2) as sales_gross,
    coalesce(ex.loading_exp,0) as loading_exp, coalesce(ex.unloading_exp,0) as unloading_exp,
    coalesce(ex.transport_exp_other,0) as transport_exp_other, coalesce(ex.other_exp,0) as other_exp,
    coalesce(ex.expense_payable,0) as expense_payable,
    coalesce(al.supplier_paid,0) as supplier_paid, coalesce(al.buyer_received,0) as buyer_received,
    coalesce(al.transport_paid,0) as transport_paid, coalesce(al.other_paid,0) as other_paid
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
)
select calc.*,
  sales_amount - purchase_amount as gross_margin,
  sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0) as net_profit,
  case when delivered_kg > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / (delivered_kg/100), 2) end as profit_per_qtl,
  case when sales_amount > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / sales_amount * 100, 2) end as margin_pct,
  round(coalesce(expected_qty_kg,0) * (public.rate_per_kg(selling_rate, selling_rate_unit) - public.rate_per_kg(purchase_rate, purchase_rate_unit)), 2)
    - loading_exp - unloading_exp - transport_exp - other_exp as estimated_profit,
  (truck_count > 0 and delivered_trucks = truck_count and status in ('delivered','completed')) as is_final,
  greatest(purchase_total - supplier_paid - coalesce(adj.sup,0) - coalesce(rec.supplier_recovery,0), 0) as supplier_balance,
  greatest(sales_total + coalesce(rec.buyer_recovery,0) - buyer_received + coalesce(adj.buy,0), 0) as buyer_balance,
  greatest(coalesce(rec.freight_we_owe,0) - transport_paid, 0) as transport_balance,
  case
    when status = 'cancelled' then 'unsettled'
    when (supplier_paid + buyer_received + transport_paid + other_paid) = 0 then 'unsettled'
    when supplier_paid + coalesce(adj.sup,0) + coalesce(rec.supplier_recovery,0) >= purchase_total
      and buyer_received - coalesce(adj.buy,0) >= sales_total + coalesce(rec.buyer_recovery,0)
      and transport_paid >= coalesce(rec.freight_we_owe,0) and (purchase_total + sales_total) > 0 then 'settled'
    else 'partially_settled' end as payment_status,
  coalesce(adj.net,0) as adjustment_net,
  coalesce(rec.supplier_recovery,0) as supplier_recovery,
  coalesce(rec.buyer_recovery,0) as buyer_recovery
from calc
left join adj on adj.deal_id = calc.id
left join rec on rec.deal_id = calc.id;

create or replace view public.truck_summary with (security_invoker = true) as
select
  t.id, t.deal_id, t.vehicle_no, t.transporter_id, t.driver_name, t.driver_mobile,
  t.lr_no, t.loading_date, t.delivery_date, t.supplier_net_kg, t.buyer_net_kg,
  t.freight_amount, t.status, t.remarks, t.created_at, t.updated_at,
  t.freight_rate, t.freight_rate_unit,
  p.name as transporter_name,
  case when t.buyer_net_kg is null then null else t.supplier_net_kg - t.buyer_net_kg end as shortage_kg,
  case when t.buyer_net_kg is null or t.supplier_net_kg = 0 then null
    else round((t.supplier_net_kg - t.buyer_net_kg) / t.supplier_net_kg * 100, 2) end as shortage_pct,
  coalesce((select sum(a.amount) from payment_allocations a
    join payments py on py.id = a.payment_id
    where a.truck_id = t.id and py.status = 'posted'), 0) as freight_paid,
  t.freight_qty_kg,
  t.paid_by,
  t.payer
from public.deal_trucks t
left join public.parties p on p.id = t.transporter_id;

create or replace view public.expense_report with (security_invoker = true) as
select
  e.id, e.deal_id, e.side, e.category_id, e.payee_party_id, e.expense_date,
  e.description, e.amount, e.gst_applicable, e.gst_pct, e.gst_type,
  e.tax_inclusive, e.invoice_no, e.invoice_date, e.created_at, e.updated_at,
  c.name as category_name, d.deal_no, d.deal_date, d.commodity_id,
  pa.name as payee_name, g.taxable, g.tax, g.taxable + g.tax as total,
  e.paid_by,
  e.payer
from public.deal_expenses e
join public.expense_categories c on c.id = e.category_id
join public.deals d on d.id = e.deal_id
left join public.parties pa on pa.id = e.payee_party_id
cross join lateral public.gst_split(e.amount, e.gst_applicable, e.gst_pct, e.tax_inclusive) g;

select public.sync_deal_postings(id) from public.deals;
