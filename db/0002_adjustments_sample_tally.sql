-- ===== OTHER ADJUSTMENTS (manual, balanced, cancel-by-reversal) =====
insert into public.accounts(code, name, kind, is_system)
select 'ADJ', 'Other Adjustments', 'expense'::public.account_kind, true
where not exists (select 1 from public.accounts where code = 'ADJ');

create table public.adjustments (
  id uuid primary key default gen_random_uuid(),
  adj_no text unique,
  adj_date date not null default current_date,
  party_id uuid not null references public.parties(id),
  deal_id uuid references public.deals(id),
  treatment text not null check (treatment in ('debit','credit')),
  amount numeric(16,2) not null check (amount > 0),
  description text not null,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancelled_at timestamptz, cancel_reason text, cancelled_by uuid,
  client_ref uuid unique,
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index adjustments_party_idx on public.adjustments(party_id);
create index adjustments_deal_idx on public.adjustments(deal_id);
grant select on public.adjustments to authenticated;
grant all on public.adjustments to service_role;
alter table public.adjustments enable row level security;
create policy "staff read" on public.adjustments for select to authenticated using ((select public.is_staff()));
create trigger audit_adjustments after insert or update or delete on public.adjustments for each row execute function public.trg_audit();

-- treatment 'debit'  : Dr party (they owe us more / we owe them less), Cr Other Adjustments (adds to profit)
-- treatment 'credit' : Dr Other Adjustments (reduces profit), Cr party
create or replace function public.create_adjustment(_adj jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_party uuid; v_deal uuid; v_amt numeric; v_tr text; v_desc text; v_date date; d record; ctl uuid; existing uuid; aid uuid; pname text;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if (_adj->>'client_ref') is not null then
    select id into existing from adjustments where client_ref = (_adj->>'client_ref')::uuid;
    if existing is not null then return existing; end if;
  end if;
  v_party := nullif(_adj->>'party_id','')::uuid;
  v_deal := nullif(_adj->>'deal_id','')::uuid;
  v_amt := round((_adj->>'amount')::numeric, 2);
  v_tr := _adj->>'treatment';
  v_desc := trim(coalesce(_adj->>'description',''));
  v_date := coalesce((_adj->>'adj_date')::date, current_date);
  if v_amt is null or v_amt <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if v_tr is null or v_tr not in ('debit','credit') then raise exception 'Choose debit or credit'; end if;
  if v_desc = '' then raise exception 'A description is required'; end if;
  select name into pname from parties where id = v_party;
  if pname is null then raise exception 'Choose a party'; end if;
  if v_deal is not null then
    select * into d from deals where id = v_deal;
    if d.id is null then raise exception 'Deal not found'; end if;
    if d.status = 'cancelled' then raise exception 'Deal % is cancelled', d.deal_no; end if;
    ctl := case when d.buyer_id = v_party and d.supplier_id <> v_party then acct('AR') else acct('AP') end;
  else
    ctl := case when exists(select 1 from party_roles where party_id = v_party and role = 'buyer')
                 and not exists(select 1 from party_roles where party_id = v_party and role in ('supplier','transporter'))
                then acct('AR') else acct('AP') end;
  end if;
  insert into adjustments(adj_no, adj_date, party_id, deal_id, treatment, amount, description, client_ref, is_sample)
  values (next_number('AJ', v_date), v_date, v_party, v_deal, v_tr, v_amt, v_desc, (_adj->>'client_ref')::uuid, coalesce((_adj->>'is_sample')::boolean,false))
  returning id into aid;
  perform sync_entry('adjustment', aid, v_date, v_deal, null, 'Adjustment – ' || pname || ' – ' || v_desc,
    case when v_tr = 'debit' then jsonb_build_array(
      jsonb_build_object('account', ctl, 'party', v_party, 'debit', v_amt, 'credit', 0),
      jsonb_build_object('account', acct('ADJ'), 'debit', 0, 'credit', v_amt))
    else jsonb_build_array(
      jsonb_build_object('account', acct('ADJ'), 'debit', v_amt, 'credit', 0),
      jsonb_build_object('account', ctl, 'party', v_party, 'debit', 0, 'credit', v_amt)) end);
  return aid;
end $$;

create or replace function public.cancel_adjustment(_adjustment_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e uuid;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'A reason is required to cancel an adjustment'; end if;
  update adjustments set status = 'cancelled', cancelled_at = now(), cancel_reason = _reason, cancelled_by = auth.uid()
    where id = _adjustment_id and status = 'posted';
  if not found then raise exception 'Adjustment not found or already cancelled'; end if;
  for e in select id from journal_entries where source_type = 'adjustment' and source_id = _adjustment_id and not is_reversal and reversed_by_id is null loop
    perform reverse_entry(e, 'adjustment cancelled: ' || _reason);
  end loop;
end $$;

create view public.adjustment_summary with (security_invoker = true) as
select a.*, p.name as party_name, d.deal_no, u.full_name as created_by_name, cu.full_name as cancelled_by_name,
  (select je.entry_no from public.journal_entries je where je.source_type = 'adjustment' and je.source_id = a.id and not je.is_reversal order by je.created_at limit 1) as entry_no
from public.adjustments a join public.parties p on p.id = a.party_id
left join public.deals d on d.id = a.deal_id
left join public.user_profiles u on u.id = a.created_by
left join public.user_profiles cu on cu.id = a.cancelled_by;
grant select on public.adjustment_summary to authenticated;

-- deal figures now include posted adjustments (new column appended: adjustment_net)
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
    coalesce(sum(freight_amount) filter (where status <> 'cancelled'),0) as freight_total
  from public.deal_trucks group by deal_id
), ex as (
  select e.deal_id,
    coalesce(sum(g.taxable) filter (where e.side = 'supplier'),0) as loading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'buyer'),0) as unloading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'transport'),0) as transport_exp_other,
    coalesce(sum(g.taxable) filter (where e.side = 'other'),0) as other_exp,
    coalesce(sum(g.taxable + g.tax),0) as expense_payable,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'supplier'),0) as supplier_side_exp_total,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'buyer'),0) as buyer_side_exp_total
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
    base.freight_total + base.transport_exp_other as transport_exp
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
)
select calc.*,
  sales_amount - purchase_amount as gross_margin,
  sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0) as net_profit,
  case when delivered_kg > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / (delivered_kg/100), 2) end as profit_per_qtl,
  case when sales_amount > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp + coalesce(adj.net,0)) / sales_amount * 100, 2) end as margin_pct,
  -- estimate used before any delivery weights exist
  round(coalesce(expected_qty_kg,0) * (public.rate_per_kg(selling_rate, selling_rate_unit) - public.rate_per_kg(purchase_rate, purchase_rate_unit)), 2)
    - loading_exp - unloading_exp - transport_exp - other_exp as estimated_profit,
  (truck_count > 0 and delivered_trucks = truck_count and status in ('delivered','completed')) as is_final,
  greatest(purchase_total - supplier_paid - coalesce(adj.sup,0), 0) as supplier_balance,
  greatest(sales_total - buyer_received + coalesce(adj.buy,0), 0) as buyer_balance,
  greatest(freight_total - transport_paid, 0) as transport_balance,
  case
    when status = 'cancelled' then 'unsettled'
    when (supplier_paid + buyer_received + transport_paid + other_paid) = 0 then 'unsettled'
    when supplier_paid + coalesce(adj.sup,0) >= purchase_total and buyer_received - coalesce(adj.buy,0) >= sales_total and transport_paid >= freight_total and (purchase_total + sales_total) > 0 then 'settled'
    else 'partially_settled' end as payment_status,
  coalesce(adj.net,0) as adjustment_net
from calc left join adj on adj.deal_id = calc.id;

-- ===== SAMPLE DATA GENERATOR (everything it creates is flagged is_sample) =====
create or replace function public.generate_sample_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sup uuid[] := '{}'; buy uuid[] := '{}'; trn uuid[] := '{}';
  pid uuid; did uuid; tid uuid; r jsonb; t jsonb; e jsonb; s record; amt numeric; ddate date; first_deal uuid;
  maize uuid; paddy uuid; cash uuid := acct('CASH'); bank uuid; v_mode text; n_deals int := 0; n_trucks int := 0; n_pay int := 0;
  plist jsonb := '[
    {"n":"Sri Basaveshwara Traders","c":"Davangere","s":"Karnataka","r":"supplier"},
    {"n":"Venkateshwara Agro Suppliers","c":"Nizamabad","s":"Telangana","r":"supplier"},
    {"n":"Raghavendra Grain Merchants","c":"Karimnagar","s":"Telangana","r":"supplier"},
    {"n":"Kongu Poultry Feeds","c":"Namakkal","s":"Tamil Nadu","r":"buyer"},
    {"n":"Godavari Rice Exports","c":"Kakinada","s":"Andhra Pradesh","r":"buyer"},
    {"n":"Deccan Starch Industries","c":"Hyderabad","s":"Telangana","r":"buyer"},
    {"n":"Sri Maruthi Roadlines","c":"Davangere","s":"Karnataka","r":"transporter"},
    {"n":"Balaji Lorry Transport","c":"Nizamabad","s":"Telangana","r":"transporter"}]';
  spec jsonb := '[
    {"days":78,"com":"Maize","sup":1,"buy":1,"pr":2150,"pu":"quintal","sr":23800,"su":"mt","from":"Davangere","to":"Namakkal","qty":51000,"sp":1,"br":1,"trp":1,"done":true,
     "trucks":[{"v":"KA17C4521","tr":1,"s":25340,"b":25290,"f":38000,"st":"delivered"},{"v":"KA17D9034","tr":1,"s":26110,"b":26050,"f":39000,"st":"delivered"}],
     "exp":[{"side":"supplier","cat":"Loading","amt":2600},{"side":"supplier","cat":"Hamali","amt":1800},{"side":"buyer","cat":"Unloading","amt":2400},{"side":"other","cat":"Commission","amt":5000}]},
    {"days":61,"com":"Paddy","sup":2,"buy":2,"pr":2280,"pu":"quintal","sr":2420,"su":"quintal","from":"Nizamabad","to":"Kakinada","qty":75000,"sp":1,"br":0.7,"trp":1,"done":false,
     "trucks":[{"v":"TS16UB7712","tr":2,"s":24860,"b":24860,"f":21000,"st":"delivered"},{"v":"TS16UC3308","tr":2,"s":25420,"b":25330,"f":21500,"st":"delivered"},{"v":"AP05TX6641","tr":2,"s":24990,"b":24930,"f":21000,"st":"delivered"}],
     "exp":[{"side":"supplier","cat":"Loading","amt":3600},{"side":"supplier","cat":"Weighbridge","amt":900},{"side":"buyer","cat":"Unloading","amt":3300}]},
    {"days":40,"com":"Maize","sup":3,"buy":3,"pr":21800,"pu":"mt","sr":2290,"su":"quintal","from":"Karimnagar","to":"Hyderabad","qty":53000,"sp":0.5,"br":0.4,"trp":0.5,"done":false,
     "trucks":[{"v":"TS02UD1187","tr":2,"s":27150,"b":27060,"f":16500,"st":"delivered"},{"v":"TS02UE5520","tr":2,"s":26480,"b":26480,"f":16000,"st":"delivered"}],
     "exp":[{"side":"supplier","cat":"Loading","amt":2700},{"side":"buyer","cat":"Unloading","amt":2300}]},
    {"days":19,"com":"Paddy","sup":1,"buy":2,"pr":2310,"pu":"quintal","sr":24500,"su":"mt","from":"Davangere","to":"Kakinada","qty":51000,"sp":0.3,"br":0,"trp":0,"done":false,
     "trucks":[{"v":"KA17F2260","tr":1,"s":25200,"b":25110,"f":36000,"st":"delivered"},{"v":"KA17G7781","tr":1,"s":25640,"f":36500,"st":"in_transit"}],
     "exp":[{"side":"supplier","cat":"Loading","amt":2500}]},
    {"days":6,"com":"Maize","sup":2,"buy":1,"pr":2175,"pu":"quintal","sr":2360,"su":"quintal","from":"Nizamabad","to":"Namakkal","qty":78000,"sp":0.15,"br":0,"trp":0,"done":false,
     "trucks":[{"v":"TS16UF4410","tr":2,"s":26030,"f":41000,"st":"in_transit"},{"v":"TS16UG9052","tr":2,"s":25710,"f":41000,"st":"in_transit"},{"v":"TS16UH3376","tr":1,"s":25980,"f":41500,"st":"loaded"}],
     "exp":[{"side":"supplier","cat":"Loading","amt":3900}]},
    {"days":2,"com":"Maize","sup":3,"buy":3,"pr":21900,"pu":"mt","sr":2300,"su":"quintal","from":"Karimnagar","to":"Hyderabad","qty":50000,"sp":0,"br":0,"trp":0,"done":false,"trucks":[],"exp":[]}]';
begin
  if not (coalesce(auth.role(),'') in ('','service_role') or has_role(auth.uid(),'admin')) then raise exception 'Only administrators can add sample data'; end if;
  if exists(select 1 from parties where is_sample) or exists(select 1 from deals where is_sample) then
    raise exception 'Sample data is already loaded. Remove it before adding it again.'; end if;
  select id into maize from commodities where lower(name) = 'maize' limit 1;
  if maize is null then insert into commodities(name, hsn_code) values ('Maize','1005') returning id into maize; end if;
  select id into paddy from commodities where lower(name) = 'paddy' limit 1;
  if paddy is null then insert into commodities(name, hsn_code) values ('Paddy','1006') returning id into paddy; end if;
  select id into bank from accounts where kind = 'bank' and active order by created_at limit 1;
  v_mode := case when bank is null then 'cash' else 'bank_transfer' end;
  bank := coalesce(bank, cash);

  for r in select * from jsonb_array_elements(plist) loop
    insert into parties(name, city, state, notes, is_sample) values ((r->>'n') || ' (Sample)', r->>'c', r->>'s', 'Sample party', true) returning id into pid;
    insert into party_roles(party_id, role) values (pid, (r->>'r')::public.party_role);
    if r->>'r' = 'supplier' then sup := sup || pid; elsif r->>'r' = 'buyer' then buy := buy || pid; else trn := trn || pid; end if;
  end loop;

  -- starting money, so the sample payments do not push cash below zero
  insert into parties(name, city, notes, is_sample) values ('Proprietor Capital (Sample)', 'Davangere', 'Sample party', true) returning id into pid;
  insert into party_roles(party_id, role) values (pid, 'other');
  perform create_payment(jsonb_build_object('payment_type','other_receipt','party_id',pid,'amount',3000000,
    'payment_date', current_date - 80, 'mode', v_mode, 'account_id', bank, 'remarks', 'Capital introduced', 'is_sample', true), '[]'::jsonb);

  for r in select * from jsonb_array_elements(spec) loop
    ddate := current_date - (r->>'days')::int;
    insert into deals(deal_date, commodity_id, supplier_id, buyer_id, purchase_rate, purchase_rate_unit, selling_rate, selling_rate_unit,
      loading_location, delivery_location, expected_qty_kg, status, is_sample, remarks, supplier_payment_terms, buyer_payment_terms)
    values (ddate, case when r->>'com' = 'Maize' then maize else paddy end, sup[(r->>'sup')::int], buy[(r->>'buy')::int],
      (r->>'pr')::numeric, (r->>'pu')::public.rate_unit, (r->>'sr')::numeric, (r->>'su')::public.rate_unit,
      r->>'from', r->>'to', (r->>'qty')::numeric, 'confirmed', true, 'Sample deal', 'Within 7 days of loading', 'Within 15 days of delivery')
    returning id into did;
    n_deals := n_deals + 1;
    if first_deal is null then first_deal := did; end if;

    for t in select * from jsonb_array_elements(r->'trucks') loop
      insert into deal_trucks(deal_id, vehicle_no, transporter_id, lr_no, loading_date, delivery_date, supplier_net_kg, buyer_net_kg, freight_amount, status)
      values (did, t->>'v', trn[(t->>'tr')::int], 'LR' || (1000 + n_trucks)::text, ddate + 1,
        case when t->>'st' = 'delivered' then ddate + 3 end, (t->>'s')::numeric, (t->>'b')::numeric, (t->>'f')::numeric, (t->>'st')::public.truck_status)
      returning id into tid;
      n_trucks := n_trucks + 1;
      amt := round((t->>'f')::numeric * (r->>'trp')::numeric, -2);
      if amt > 0 and t->>'st' = 'delivered' then
        perform create_payment(jsonb_build_object('payment_type','transporter_payment','party_id',trn[(t->>'tr')::int],'amount',amt,
          'payment_date', least(ddate + 5, current_date), 'mode', v_mode, 'account_id', bank, 'remarks', 'Freight ' || (t->>'v'), 'is_sample', true),
          jsonb_build_array(jsonb_build_object('deal_id', did, 'truck_id', tid, 'amount', amt)));
        n_pay := n_pay + 1;
      end if;
    end loop;

    for e in select * from jsonb_array_elements(r->'exp') loop
      insert into deal_expenses(deal_id, side, category_id, expense_date, description, amount)
      values (did, (e->>'side')::public.expense_side,
        coalesce((select id from expense_categories where name = e->>'cat' limit 1), (select id from expense_categories order by name limit 1)),
        ddate + 1, (e->>'cat') || ' charges', (e->>'amt')::numeric);
    end loop;

    select purchase_total, sales_total into s from deal_summary where id = did;
    if (r->>'sp')::numeric > 0 then
      amt := case when (r->>'sp')::numeric >= 1 then s.purchase_total else round(s.purchase_total * (r->>'sp')::numeric, -3) end;
      if amt > 0 then
        perform create_payment(jsonb_build_object('payment_type','supplier_payment','party_id',sup[(r->>'sup')::int],'amount',amt,
          'payment_date', least(ddate + 4, current_date), 'mode', v_mode, 'account_id', bank, 'remarks', 'Against purchase', 'is_sample', true),
          jsonb_build_array(jsonb_build_object('deal_id', did, 'amount', amt)));
        n_pay := n_pay + 1;
      end if;
    end if;
    if (r->>'br')::numeric > 0 then
      amt := case when (r->>'br')::numeric >= 1 then s.sales_total else round(s.sales_total * (r->>'br')::numeric, -3) end;
      if amt > 0 then
        perform create_payment(jsonb_build_object('payment_type','buyer_receipt','party_id',buy[(r->>'buy')::int],'amount',amt,
          'payment_date', least(ddate + 9, current_date), 'mode', v_mode, 'account_id', bank, 'remarks', 'Against sale', 'is_sample', true),
          jsonb_build_array(jsonb_build_object('deal_id', did, 'amount', amt)));
        n_pay := n_pay + 1;
      end if;
    end if;
    if (r->>'done')::boolean then update deals set status = 'completed', is_finalized = true where id = did; end if;
  end loop;

  -- one advance kept on account and one adjustment, so those screens have something to show
  perform create_payment(jsonb_build_object('payment_type','supplier_payment','party_id',sup[3],'amount',100000,
    'payment_date', current_date - 1, 'mode', 'cash', 'account_id', cash, 'remarks', 'Advance for next lot', 'is_sample', true), '[]'::jsonb);
  perform create_adjustment(jsonb_build_object('party_id', buy[2], 'deal_id', (select id from deals where is_sample and buyer_id = buy[2] order by deal_date limit 1),
    'treatment', 'credit', 'amount', 3500, 'adj_date', current_date - 30, 'description', 'Quality discount – moisture above 14%', 'is_sample', true));
  return jsonb_build_object('parties', jsonb_array_length(plist) + 1, 'deals', n_deals, 'trucks', n_trucks, 'payments', n_pay + 2, 'adjustments', 1);
end $$;

create or replace function public.remove_sample_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (coalesce(auth.role(),'') in ('','service_role') or has_role(auth.uid(),'admin')) then raise exception 'Only admins can remove sample data'; end if;
  if exists(select 1 from payments where not is_sample and party_id in (select id from parties where is_sample))
     or exists(select 1 from deals where not is_sample and (supplier_id in (select id from parties where is_sample) or buyer_id in (select id from parties where is_sample)))
     or exists(select 1 from adjustments where not is_sample and party_id in (select id from parties where is_sample) and deal_id is null) then
    raise exception 'Some of your own deals or payments use a sample party. Remove or change those first.';
  end if;
  create temp table _sample_entries on commit drop as
    select id from journal_entries where
      deal_id in (select id from deals where is_sample) or payment_id in (select id from payments where is_sample)
      or (source_type='opening' and source_id in (select id from parties where is_sample))
      or (source_type='adjustment' and source_id in (select id from adjustments where is_sample or deal_id in (select id from deals where is_sample)));
  perform set_config('app.allow_journal_update','on',true);
  alter table journal_lines disable trigger journal_lines_guard;
  alter table journal_entries disable trigger journal_entries_guard;
  delete from journal_lines where entry_id in (select id from _sample_entries);
  delete from journal_entries where id in (select id from _sample_entries);
  alter table journal_lines enable trigger journal_lines_guard;
  alter table journal_entries enable trigger journal_entries_guard;
  delete from adjustments where is_sample or deal_id in (select id from deals where is_sample);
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
  if not exists(select 1 from adjustments) then delete from number_counters where scope like 'AJ/%'; end if;
  if not exists(select 1 from journal_entries) then delete from number_counters where scope like 'JV/%'; end if;
end $$;

-- ===== TALLY PRIME PREPARATION (no connector exists yet; nothing here talks to Tally) =====
create table public.tally_ledger_map (
  id uuid primary key default gen_random_uuid(),
  account_id uuid unique references public.accounts(id) on delete cascade,
  party_id uuid unique references public.parties(id) on delete cascade,
  tally_ledger_name text not null,
  tally_group text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  check ((account_id is not null) <> (party_id is not null))
);
grant select, insert, update, delete on public.tally_ledger_map to authenticated;
grant all on public.tally_ledger_map to service_role;
alter table public.tally_ledger_map enable row level security;
create policy "staff read" on public.tally_ledger_map for select to authenticated using ((select public.is_staff()));
create policy "staff insert" on public.tally_ledger_map for insert to authenticated with check ((select public.is_staff()));
create policy "staff update" on public.tally_ledger_map for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff delete" on public.tally_ledger_map for delete to authenticated using ((select public.is_staff()));

create table public.tally_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  vouchers_sent int not null default 0,
  vouchers_failed int not null default 0,
  message text,
  started_by uuid
);
grant select on public.tally_sync_runs to authenticated;
grant all on public.tally_sync_runs to service_role;
alter table public.tally_sync_runs enable row level security;
create policy "staff read" on public.tally_sync_runs for select to authenticated using ((select public.is_staff()));

-- one row per CRM journal entry once a real connector has attempted it; app users can only read it
create table public.tally_vouchers (
  entry_id uuid primary key references public.journal_entries(id) on delete cascade,
  voucher_type text not null,
  tally_voucher_no text,
  tally_master_id text,
  sync_status text not null default 'pending' check (sync_status in ('pending','synced','failed','skipped')),
  run_id uuid references public.tally_sync_runs(id) on delete set null,
  last_attempt_at timestamptz,
  synced_at timestamptz,
  last_error text
);
create index tally_vouchers_run_idx on public.tally_vouchers(run_id);
create index tally_vouchers_status_idx on public.tally_vouchers(sync_status);
grant select on public.tally_vouchers to authenticated;
grant all on public.tally_vouchers to service_role;
alter table public.tally_vouchers enable row level security;
create policy "staff read" on public.tally_vouchers for select to authenticated using ((select public.is_staff()));

create view public.tally_voucher_queue with (security_invoker = true) as
select je.id as crm_txn_id, je.entry_no, je.entry_date, je.source_type, je.source_id, je.deal_id, d.deal_no, je.description, je.amount,
  je.is_reversal, je.reverses_id, je.created_at,
  coalesce(tv.voucher_type, case
    when je.source_type = 'purchase' then 'Purchase'
    when je.source_type = 'sale' then 'Sales'
    when je.source_type = 'payment' and py.payment_type in ('buyer_receipt','other_receipt') then 'Receipt'
    when je.source_type = 'payment' then 'Payment'
    else 'Journal' end) as voucher_type,
  coalesce(tv.sync_status, 'not_synced') as sync_status,
  tv.tally_voucher_no, tv.tally_master_id, tv.last_attempt_at, tv.synced_at, tv.last_error
from public.journal_entries je
left join public.deals d on d.id = je.deal_id
left join public.payments py on py.id = je.payment_id
left join public.tally_vouchers tv on tv.entry_id = je.id;
grant select on public.tally_voucher_queue to authenticated;

do $$ declare f text; begin
  foreach f in array array['public.create_adjustment(jsonb)','public.cancel_adjustment(uuid,text)','public.generate_sample_data()','public.remove_sample_data()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
