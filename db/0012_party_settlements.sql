-- Direct settlements: one party pays another party on our behalf (e.g. a buyer pays a seller directly,
-- or another deal's buyer pays this deal's seller). No cash moves through us: the payer's balance with us
-- drops and the receiver's balance with us drops by the same amount, in one balanced journal entry.
create table public.party_settlements (
  id uuid primary key default gen_random_uuid(),
  settlement_no text unique,
  settlement_date date not null default current_date,
  from_party_id uuid not null references public.parties(id),
  to_party_id uuid not null references public.parties(id),
  from_deal_id uuid references public.deals(id),
  to_deal_id uuid references public.deals(id),
  amount numeric(14,2) not null check (amount > 0),
  description text,
  reference text,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancelled_at timestamptz, cancel_reason text, cancelled_by uuid,
  client_ref uuid unique,
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_party_id <> to_party_id)
);
create index party_settlements_from_party on public.party_settlements(from_party_id);
create index party_settlements_to_party on public.party_settlements(to_party_id);
create index party_settlements_from_deal on public.party_settlements(from_deal_id);
create index party_settlements_to_deal on public.party_settlements(to_deal_id);
grant select on public.party_settlements to authenticated;
grant all on public.party_settlements to service_role;
alter table public.party_settlements enable row level security;
create policy "staff read settlements" on public.party_settlements for select to authenticated using ((select public.is_staff()));
create trigger audit_settlements after insert or update or delete on public.party_settlements for each row execute function public.trg_audit();

-- clearing account used only when a settlement links two different deals (always nets to zero)
insert into public.accounts(code,name,kind,is_system) values ('SETTLE','Direct Settlement Clearing','equity',true)
on conflict (code) do nothing;

-- which control account holds this party's balance, in the context of a deal when given
create or replace function public.party_control(_party uuid, _deal uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case
    when _deal is not null and exists(select 1 from deals where id = _deal and buyer_id = _party and supplier_id <> _party) then acct('AR')
    when _deal is not null and exists(select 1 from deals where id = _deal and supplier_id = _party) then acct('AP')
    when exists(select 1 from party_roles where party_id = _party and role = 'buyer')
      and not exists(select 1 from party_roles where party_id = _party and role in ('supplier','transporter')) then acct('AR')
    else acct('AP') end
$$;

create or replace function public.create_settlement(_s jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_from uuid; v_to uuid; v_fd uuid; v_td uuid; v_amt numeric; v_date date; existing uuid; sid uuid; fname text; tname text; v_desc text;
  fdno text; tdno text; v_sample boolean; v_no text;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if (_s->>'client_ref') is not null then
    select id into existing from party_settlements where client_ref = (_s->>'client_ref')::uuid;
    if existing is not null then return existing; end if;
  end if;
  v_from := nullif(_s->>'from_party_id','')::uuid; v_to := nullif(_s->>'to_party_id','')::uuid;
  v_fd := nullif(_s->>'from_deal_id','')::uuid; v_td := nullif(_s->>'to_deal_id','')::uuid;
  v_amt := round((_s->>'amount')::numeric, 2);
  v_date := coalesce(nullif(_s->>'settlement_date','')::date, current_date);
  v_desc := nullif(trim(coalesce(_s->>'description','')),'');
  select name into fname from parties where id = v_from;
  select name into tname from parties where id = v_to;
  if fname is null then raise exception 'Choose who paid'; end if;
  if tname is null then raise exception 'Choose who received the money'; end if;
  if v_from = v_to then raise exception 'Payer and receiver must be different parties'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if v_fd is not null then
    select deal_no into fdno from deals where id = v_fd and v_from in (supplier_id, buyer_id);
    if not found then raise exception 'The payer is not a party to the chosen deal'; end if;
  end if;
  if v_td is not null then
    select deal_no into tdno from deals where id = v_td and v_to in (supplier_id, buyer_id);
    if not found then raise exception 'The receiver is not a party to the chosen deal'; end if;
  end if;
  v_sample := coalesce((_s->>'is_sample')::boolean,false)
    or exists(select 1 from parties where id in (v_from, v_to) and is_sample)
    or exists(select 1 from deals where id in (v_fd, v_td) and is_sample);
  v_no := next_number('ST', v_date);
  insert into party_settlements(settlement_no, settlement_date, from_party_id, to_party_id, from_deal_id, to_deal_id, amount, description, reference, client_ref, is_sample)
  values (v_no, v_date, v_from, v_to, v_fd, v_td, v_amt, v_desc, nullif(_s->>'reference',''), nullif(_s->>'client_ref','')::uuid, v_sample)
  returning id into sid;
  -- receiver: we owe them less (or they owe us more) -> debit; payer: they owe us less (or we owe them more) -> credit
  if v_fd is not null and v_td is not null and v_fd <> v_td then
    -- two deals: one balanced entry per deal through the clearing account, so each deal's ledger shows its own side
    perform sync_entry('settlement', sid, v_date, v_td, null,
      'Direct settlement ' || v_no || ' – ' || tname || ' was paid directly by ' || fname || ' (deal ' || fdno || ') on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', party_control(v_to, v_td), 'party', v_to, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', acct('SETTLE'), 'party', null, 'debit', 0, 'credit', v_amt)));
    perform sync_entry('settlement_out', sid, v_date, v_fd, null,
      'Direct settlement ' || v_no || ' – ' || fname || ' paid ' || tname || ' (deal ' || tdno || ') directly on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', acct('SETTLE'), 'party', null, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', party_control(v_from, v_fd), 'party', v_from, 'debit', 0, 'credit', v_amt)));
  else
    perform sync_entry('settlement', sid, v_date, coalesce(v_td, v_fd), null,
      'Direct settlement ' || v_no || ' – ' || fname || ' paid ' || tname || ' directly on our behalf, no cash through us' || coalesce(' – ' || v_desc, ''),
      jsonb_build_array(
        jsonb_build_object('account', party_control(v_to, v_td), 'party', v_to, 'debit', v_amt, 'credit', 0),
        jsonb_build_object('account', party_control(v_from, v_fd), 'party', v_from, 'debit', 0, 'credit', v_amt)));
  end if;
  return sid;
end $$;

create or replace function public.cancel_settlement(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e uuid;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'A reason is required to cancel a settlement'; end if;
  update party_settlements set status = 'cancelled', cancelled_at = now(), cancel_reason = _reason, cancelled_by = auth.uid()
    where id = _id and status = 'posted';
  if not found then raise exception 'Settlement not found or already cancelled'; end if;
  for e in select id from journal_entries where source_type in ('settlement','settlement_out') and source_id = _id and not is_reversal and reversed_by_id is null loop
    perform reverse_entry(e, 'settlement cancelled: ' || _reason);
  end loop;
end $$;

revoke execute on function public.create_settlement(jsonb), public.cancel_settlement(uuid,text), public.party_control(uuid,uuid) from public, anon;
grant execute on function public.create_settlement(jsonb), public.cancel_settlement(uuid,text) to authenticated;

create view public.settlement_summary with (security_invoker = true) as
select s.*, fp.name as from_party_name, tp.name as to_party_name, fd.deal_no as from_deal_no, td.deal_no as to_deal_no
from public.party_settlements s
join public.parties fp on fp.id = s.from_party_id
join public.parties tp on tp.id = s.to_party_id
left join public.deals fd on fd.id = s.from_deal_id
left join public.deals td on td.id = s.to_deal_id;
grant select on public.settlement_summary to authenticated;

-- who owes whom inside a deal because one side paid a charge another side bears
create view public.deal_cross_dues with (security_invoker = true) as
select deal_id, borne, payer, sum(amount) as amount, count(*) as items from (
  select t.deal_id, t.paid_by as borne, t.payer, t.freight_amount as amount
    from public.deal_trucks t where t.status <> 'cancelled' and t.freight_amount > 0 and t.paid_by <> t.payer
  union all
  select e.deal_id, e.paid_by, e.payer, g.taxable + g.tax
    from public.deal_expenses e cross join lateral public.gst_split(e.amount, e.gst_applicable, e.gst_pct, e.tax_inclusive) g
    where e.paid_by <> e.payer
) x group by deal_id, borne, payer;
grant select on public.deal_cross_dues to authenticated;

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
), st as (
  select dd.id as deal_id,
    coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.to_deal_id = dd.id and s.to_party_id = dd.supplier_id),0)
      - coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.from_deal_id = dd.id and s.from_party_id = dd.supplier_id),0) as to_supplier,
    coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.from_deal_id = dd.id and s.from_party_id = dd.buyer_id and dd.buyer_id <> dd.supplier_id),0)
      - coalesce((select sum(s.amount) from public.party_settlements s where s.status = 'posted' and s.to_deal_id = dd.id and s.to_party_id = dd.buyer_id and dd.buyer_id <> dd.supplier_id),0) as from_buyer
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


-- sample-data removal also clears settlements that touch sample parties or deals
CREATE OR REPLACE FUNCTION public.remove_sample_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not (coalesce(auth.role(),'') in ('','service_role') or has_role(auth.uid(),'admin')) then raise exception 'Only admins can remove sample data'; end if;
  if exists(select 1 from payments where not is_sample and party_id in (select id from parties where is_sample))
     or exists(select 1 from deals where not is_sample and (supplier_id in (select id from parties where is_sample) or buyer_id in (select id from parties where is_sample)))
     or exists(select 1 from adjustments where not is_sample and party_id in (select id from parties where is_sample) and deal_id is null) then
    raise exception 'Some of your own deals or payments use a sample party. Remove or change those first.';
  end if;
  create temp table _sample_settlements on commit drop as
    select id from party_settlements where is_sample
      or from_party_id in (select id from parties where is_sample) or to_party_id in (select id from parties where is_sample)
      or from_deal_id in (select id from deals where is_sample) or to_deal_id in (select id from deals where is_sample);
  create temp table _sample_entries on commit drop as
    select id from journal_entries where
      deal_id in (select id from deals where is_sample) or payment_id in (select id from payments where is_sample)
      or (source_type='opening' and source_id in (select id from parties where is_sample))
      or (source_type='adjustment' and source_id in (select id from adjustments where is_sample or deal_id in (select id from deals where is_sample)))
      or (source_type in ('settlement','settlement_out') and source_id in (select id from _sample_settlements));
  perform set_config('app.allow_journal_update','on',true);
  alter table journal_lines disable trigger journal_lines_guard;
  alter table journal_entries disable trigger journal_entries_guard;
  delete from journal_lines where entry_id in (select id from _sample_entries);
  delete from journal_entries where id in (select id from _sample_entries);
  alter table journal_lines enable trigger journal_lines_guard;
  alter table journal_entries enable trigger journal_entries_guard;
  delete from adjustments where is_sample or deal_id in (select id from deals where is_sample);
  delete from party_settlements where id in (select id from _sample_settlements);
  delete from payments where is_sample;
  alter table deals disable trigger deals_bd;
  alter table deal_trucks disable trigger trucks_post;
  alter table deal_expenses disable trigger expenses_post;
  delete from deals where is_sample;
  alter table deals enable trigger deals_bd;
  alter table deal_trucks enable trigger trucks_post;
  alter table deal_expenses enable trigger expenses_post;
  delete from parties where is_sample;
  -- numbering restarts only where nothing real is left
  if not exists(select 1 from deals) then delete from number_counters where scope like 'DL/%'; end if;
  if not exists(select 1 from payments) then delete from number_counters where scope like 'PY/%' or scope like 'RC/%'; end if;
  if not exists(select 1 from party_settlements) then delete from number_counters where scope like 'ST/%'; end if;
  if not exists(select 1 from adjustments) then delete from number_counters where scope like 'AJ/%'; end if;
  if not exists(select 1 from journal_entries) then delete from number_counters where scope like 'JV/%'; end if;
end $function$;
