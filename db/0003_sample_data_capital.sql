-- sample set brings its own starting money; removal deletes original and reversal entries together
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

