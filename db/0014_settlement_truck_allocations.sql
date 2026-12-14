-- A direct settlement can identify each transporter truck and an atomic payment batch.
alter table public.party_settlements add column from_truck_id uuid references public.deal_trucks(id),
  add column to_truck_id uuid references public.deal_trucks(id),
  add column batch_ref uuid,
  add column batch_payload jsonb;
create index settlements_from_truck_idx on public.party_settlements(from_truck_id);
create index settlements_to_truck_idx on public.party_settlements(to_truck_id);
create index settlements_batch_ref_idx on public.party_settlements(batch_ref);

do $$ begin
  if not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created') then
    create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
  end if;
end $$;

create or replace view public.truck_summary with (security_invoker=true) as
select t.id,t.deal_id,t.vehicle_no,t.transporter_id,t.driver_name,t.driver_mobile,t.lr_no,t.loading_date,t.delivery_date,
 t.supplier_net_kg,t.buyer_net_kg,t.freight_amount,t.status,t.remarks,t.created_at,t.updated_at,t.freight_rate,t.freight_rate_unit,
 p.name as transporter_name,
 case when t.buyer_net_kg is null then null else t.supplier_net_kg-t.buyer_net_kg end as shortage_kg,
 case when t.buyer_net_kg is null or t.supplier_net_kg=0 then null else round((t.supplier_net_kg-t.buyer_net_kg)/t.supplier_net_kg*100,2) end as shortage_pct,
 coalesce((select sum(a.amount) from payment_allocations a join payments py on py.id=a.payment_id where a.truck_id=t.id and py.status='posted'),0)
 + coalesce((select sum(s.amount) from party_settlements s where s.to_truck_id=t.id and s.status='posted'),0)
 - coalesce((select sum(s.amount) from party_settlements s where s.from_truck_id=t.id and s.status='posted'),0) as freight_paid,
 t.freight_qty_kg,t.paid_by,t.payer
from deal_trucks t left join parties p on p.id=t.transporter_id;

create or replace function public.create_settlement(_s jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_from uuid; v_to uuid; v_fd uuid; v_td uuid; v_amt numeric; v_date date; existing uuid; sid uuid; fname text; tname text; v_desc text;
  fdno text; tdno text; v_sample boolean; v_no text; v_ft uuid; v_tt uuid; v_due numeric;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if (_s->>'client_ref') is not null then
    select id into existing from party_settlements where client_ref = (_s->>'client_ref')::uuid;
    if existing is not null then return existing; end if;
  end if;
  v_from := nullif(_s->>'from_party_id','')::uuid; v_to := nullif(_s->>'to_party_id','')::uuid;
  v_fd := nullif(_s->>'from_deal_id','')::uuid; v_td := nullif(_s->>'to_deal_id','')::uuid;
  v_ft := nullif(_s->>'from_truck_id','')::uuid; v_tt := nullif(_s->>'to_truck_id','')::uuid;
  v_amt := round((_s->>'amount')::numeric, 2);
  v_date := coalesce(nullif(_s->>'settlement_date','')::date, current_date);
  v_desc := nullif(trim(coalesce(_s->>'description','')),'');
  select name into fname from parties where id = v_from;
  select name into tname from parties where id = v_to;
  if fname is null then raise exception 'Choose who paid'; end if;
  if tname is null then raise exception 'Choose who received the money'; end if;
  if v_from = v_to then raise exception 'Payer and receiver must be different parties'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Amount must be greater than zero'; end if;
  -- Lock and validate truck ownership before accepting a freight allocation.
  if v_ft is not null then
    perform 1 from deal_trucks where id = v_ft and deal_id = v_fd and transporter_id = v_from and status <> 'cancelled' and payer = 'us' for update;
    if not found then raise exception 'The payer truck does not belong to this party and deal'; end if;
  end if;
  if v_tt is not null then
    perform 1 from deal_trucks where id = v_tt and deal_id = v_td and transporter_id = v_to and status <> 'cancelled' and payer = 'us' for update;
    if not found then raise exception 'The receiver truck does not belong to this party and deal'; end if;
    select greatest(freight_amount - freight_paid, 0) into v_due from truck_summary where id = v_tt;
    if v_amt > v_due then raise exception 'Truck allocation exceeds its unpaid freight'; end if;
  end if;
  if v_fd is not null then
    select deal_no into fdno from deals where id = v_fd and status <> 'cancelled' and (v_from in (supplier_id, buyer_id) or v_ft is not null);
    if not found then raise exception 'The payer is not a party to the chosen deal'; end if;
  end if;
  if v_td is not null then
    select deal_no into tdno from deals where id = v_td and status <> 'cancelled' and (v_to in (supplier_id, buyer_id) or v_tt is not null);
    if not found then raise exception 'The receiver is not a party to the chosen deal'; end if;
  end if;
  v_sample := coalesce((_s->>'is_sample')::boolean,false)
    or exists(select 1 from parties where id in (v_from, v_to) and is_sample)
    or exists(select 1 from deals where id in (v_fd, v_td) and is_sample);
  v_no := next_number('ST', v_date);
  insert into party_settlements(settlement_no, settlement_date, from_party_id, to_party_id, from_deal_id, to_deal_id, amount, description, reference, client_ref, is_sample, from_truck_id, to_truck_id, batch_ref, batch_payload)
  values (v_no, v_date, v_from, v_to, v_fd, v_td, v_amt, v_desc, nullif(_s->>'reference',''), nullif(_s->>'client_ref','')::uuid, v_sample, v_ft, v_tt, nullif(_s->>'batch_ref','')::uuid, _s->'batch_payload')
  returning id into sid;
  v_desc := concat_ws(' – ', v_desc, (select 'Payer truck ' || vehicle_no from deal_trucks where id = v_ft), (select 'Receiver truck ' || vehicle_no from deal_trucks where id = v_tt));
  -- receiver: we owe them less (or they owe us more) -> debit; payer: they owe us less (or we owe them more) -> credit
  if v_fd is not null and v_td is not null and v_fd <> v_td then
    -- two deals: one balanced entry per deal through the clearing account, so each deal's ledger shows its own side
    perform sync_entry('settlement', sid, v_date, v_td, null,
      'Direct settlement ' || v_no || ' – ' || tname || ' was paid directly by ' || fname || ' (deal ' || fdno || ') on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', case when v_tt is not null then acct('AP') else party_control(v_to, v_td) end, 'party', v_to, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', acct('SETTLE'), 'party', null, 'debit', 0, 'credit', v_amt)));
    perform sync_entry('settlement_out', sid, v_date, v_fd, null,
      'Direct settlement ' || v_no || ' – ' || fname || ' paid ' || tname || ' (deal ' || tdno || ') directly on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', acct('SETTLE'), 'party', null, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', case when v_ft is not null then acct('AP') else party_control(v_from, v_fd) end, 'party', v_from, 'debit', 0, 'credit', v_amt)));
  else
    perform sync_entry('settlement', sid, v_date, coalesce(v_td, v_fd), null,
      'Direct settlement ' || v_no || ' – ' || fname || ' paid ' || tname || ' directly on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', case when v_tt is not null then acct('AP') else party_control(v_to, v_td) end, 'party', v_to, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', case when v_ft is not null then acct('AP') else party_control(v_from, v_fd) end, 'party', v_from, 'debit', 0, 'credit', v_amt)));
  end if;
  return sid;
end $$;


-- Pair allocations from both sides inside one transaction; never leave a half-saved payment.
create or replace function public.create_settlement_batch(_s jsonb, _from_allocations jsonb, _to_allocations jsonb) returns uuid[]
language plpgsql security definer set search_path=public as $$
declare ref uuid; payload jsonb; prior jsonb; ids uuid[]; a jsonb; total numeric; amt numeric;
 fi int:=0; ti int:=0; fr numeric; tr numeric; take numeric; f jsonb; t jsonb; sid uuid; seq int:=0;
begin
 if not can_post() then raise exception 'Not authorised'; end if;
 ref:=nullif(_s->>'client_ref','')::uuid;
 if ref is null then raise exception 'A payment reference is required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(ref::text,0));
 payload:=jsonb_build_object('payment',_s,'from',_from_allocations,'to',_to_allocations);
 select batch_payload into prior from party_settlements where batch_ref=ref limit 1;
 if found then
   if prior is distinct from payload then raise exception 'This payment reference has already been used for different allocations'; end if;
   select array_agg(id order by created_at,id) into ids from party_settlements where batch_ref=ref;
   return ids;
 end if;
 amt:=round((_s->>'amount')::numeric,2);
 if amt is null or amt<=0 then raise exception 'Amount must be greater than zero'; end if;
 if jsonb_typeof(_from_allocations) is distinct from 'array' or jsonb_typeof(_to_allocations) is distinct from 'array'
   or jsonb_array_length(_from_allocations)=0 or jsonb_array_length(_to_allocations)=0 then raise exception 'Allocations are required for both parties'; end if;
 for a in select value from jsonb_array_elements(_from_allocations || _to_allocations) loop
   if (a->>'amount') is null or (a->>'amount')::numeric<=0 or round((a->>'amount')::numeric,2)<>(a->>'amount')::numeric then
     raise exception 'Allocation amounts must be positive with at most two decimals';
   end if;
 end loop;
 select sum((value->>'amount')::numeric) into total from jsonb_array_elements(_from_allocations);
 if total<>amt then raise exception 'Payer allocations must equal the payment amount'; end if;
 select sum((value->>'amount')::numeric) into total from jsonb_array_elements(_to_allocations);
 if total<>amt then raise exception 'Receiver allocations must equal the payment amount'; end if;
 ids:=array[]::uuid[];
 f:=_from_allocations->fi; t:=_to_allocations->ti; fr:=(f->>'amount')::numeric; tr:=(t->>'amount')::numeric;
 while f is not null and t is not null loop
   take:=least(fr,tr); seq:=seq+1;
   sid:=create_settlement((_s - 'client_ref') || jsonb_build_object(
     'from_deal_id',f->>'deal_id','from_truck_id',f->>'truck_id','to_deal_id',t->>'deal_id','to_truck_id',t->>'truck_id',
     'amount',take,'client_ref',md5(ref::text || ':' || seq::text)::uuid,'batch_ref',ref,'batch_payload',payload));
   ids:=array_append(ids,sid); fr:=fr-take; tr:=tr-take;
   if fr=0 then fi:=fi+1; f:=_from_allocations->fi; fr:=(f->>'amount')::numeric; end if;
   if tr=0 then ti:=ti+1; t:=_to_allocations->ti; tr:=(t->>'amount')::numeric; end if;
 end loop;
 return ids;
end $$;
revoke execute on function public.create_settlement_batch(jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.create_settlement_batch(jsonb,jsonb,jsonb) to authenticated;

create or replace view public.settlement_summary with (security_invoker=true) as
select s.id,s.settlement_no,s.settlement_date,s.from_party_id,s.to_party_id,s.from_deal_id,s.to_deal_id,s.amount,s.description,s.reference,s.status,
 s.cancelled_at,s.cancel_reason,s.cancelled_by,s.client_ref,s.is_sample,s.created_by,s.created_at,
 fp.name as from_party_name,tp.name as to_party_name,fd.deal_no as from_deal_no,td.deal_no as to_deal_no,
 s.from_truck_id,s.to_truck_id,s.batch_ref,ft.vehicle_no as from_vehicle_no,tt.vehicle_no as to_vehicle_no
from party_settlements s join parties fp on fp.id=s.from_party_id join parties tp on tp.id=s.to_party_id
left join deals fd on fd.id=s.from_deal_id left join deals td on td.id=s.to_deal_id
left join deal_trucks ft on ft.id=s.from_truck_id left join deal_trucks tt on tt.id=s.to_truck_id;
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
  round(coalesce(expected_qty_kg,0) * (public.rate_per_kg(selling_rate, selling_rate_unit) - public.rate_per_kg(purchase_rate, purchase_rate_unit)), 2)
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
  coalesce(st.from_buyer,0) as buyer_settled_direct
from calc
left join adj on adj.deal_id = calc.id
left join rec on rec.deal_id = calc.id
left join st on st.deal_id = calc.id;


