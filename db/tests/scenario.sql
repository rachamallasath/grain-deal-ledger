-- Rollback-only accounting scenario. Run as one SQL statement.
-- The final RAISE EXCEPTION returns RESULT and rolls back every test row.
do $$
declare
  sup uuid; buy uuid; tr1 uuid; tr2 uuid; cap uuid; com uuid; d1 uuid;
  t1 uuid; t2 uuid; cash uuid; payment uuid; adjustment uuid;
  s record; v numeric; n integer;
begin
  select id into com from public.commodities where name = 'Maize';
  select id into cash from public.accounts where code = 'CASH';
  if com is null or cash is null then raise exception 'Starter records are missing'; end if;

  insert into public.parties(name) values ('T Supplier') returning id into sup;
  insert into public.party_roles values (sup, 'supplier');
  insert into public.parties(name) values ('T Buyer') returning id into buy;
  insert into public.party_roles values (buy, 'buyer'), (buy, 'supplier');
  insert into public.parties(name) values ('T Trans1') returning id into tr1;
  insert into public.party_roles values (tr1, 'transporter');
  insert into public.parties(name) values ('T Trans2') returning id into tr2;
  insert into public.party_roles values (tr2, 'transporter');
  insert into public.parties(name) values ('T Capital') returning id into cap;
  insert into public.party_roles values (cap, 'other');

  insert into public.deals(commodity_id, supplier_id, buyer_id, purchase_rate, purchase_rate_unit,
    selling_rate, selling_rate_unit, deal_date)
  values (com, sup, buy, 2200, 'quintal', 25000, 'mt', '2026-12-01') returning id into d1;
  insert into public.deal_trucks(deal_id, vehicle_no, transporter_id, supplier_net_kg, buyer_net_kg, freight_amount, status)
  values (d1, 'KA01', tr1, 10000, 9950, 15000, 'delivered') returning id into t1;
  insert into public.deal_trucks(deal_id, vehicle_no, transporter_id, supplier_net_kg, freight_amount, status)
  values (d1, 'KA02', tr2, 12000, 18000, 'in_transit') returning id into t2;
  insert into public.deal_expenses(deal_id, side, category_id, amount)
  values (d1, 'supplier', (select id from public.expense_categories where name = 'Loading'), 1500),
         (d1, 'buyer', (select id from public.expense_categories where name = 'Unloading'), 800);

  select * into s from public.deal_summary where id = d1;
  if s.status <> 'partially_delivered' or s.purchase_amount <> 484000 or s.sales_amount <> 248750 or s.net_profit <> -270550 then
    raise exception 'PARTIAL mismatch: %', s;
  end if;

  update public.deal_trucks set buyer_net_kg = 11900, status = 'delivered' where id = t2;
  select * into s from public.deal_summary where id = d1;
  if s.sales_amount <> 546250 or s.net_profit <> 26950 or s.shortage_kg <> 150
     or s.shortage_pct <> 0.682 or s.profit_per_qtl <> 123.34 then
    raise exception 'FULL mismatch: %', s;
  end if;

  update public.deal_trucks set buyer_net_kg = 11850 where id = t2;
  select * into s from public.deal_summary where id = d1;
  if s.sales_amount <> 545000 or s.net_profit <> 25700 then raise exception 'EDITED mismatch: %', s; end if;

  perform public.create_payment(jsonb_build_object('payment_type', 'other_receipt', 'party_id', cap,
    'amount', 200000, 'payment_date', current_date, 'mode', 'cash', 'account_id', cash), '[]'::jsonb);
  select public.create_payment(jsonb_build_object('payment_type', 'supplier_payment', 'party_id', sup,
    'amount', 100000, 'payment_date', current_date, 'mode', 'cash', 'account_id', cash),
    jsonb_build_array(jsonb_build_object('deal_id', d1, 'amount', 100000))) into payment;
  select count(*) into n from public.journal_entries where payment_id = payment and not is_reversal;
  if n <> 1 then raise exception 'Expected one live payment entry, got %', n; end if;
  select allocated into v from public.payment_summary where id = payment;
  if v <> 100000 then raise exception 'Initial allocation mismatch: %', v; end if;

  perform public.allocate_payment(payment, jsonb_build_array(jsonb_build_object('deal_id', d1, 'amount', 60000)));
  select allocated into v from public.payment_summary where id = payment;
  if v <> 60000 then raise exception 'Edited allocation mismatch: %', v; end if;

  select public.create_adjustment(jsonb_build_object('party_id', buy, 'deal_id', d1, 'treatment', 'credit',
    'amount', 100, 'adj_date', current_date, 'description', 'Scenario discount')) into adjustment;
  select net_profit into v from public.deal_summary where id = d1;
  if v <> 25600 then raise exception 'Adjustment mismatch: %', v; end if;
  perform public.cancel_adjustment(adjustment, 'Scenario reversal');
  select net_profit into v from public.deal_summary where id = d1;
  if v <> 25700 then raise exception 'Adjustment reversal mismatch: %', v; end if;

  perform public.cancel_payment(payment, 'Scenario cancellation');
  if not exists(select 1 from public.payments where id = payment and status = 'cancelled') then
    raise exception 'Payment was not cancelled';
  end if;
  if not exists(select 1 from public.journal_entries where payment_id = payment and is_reversal) then
    raise exception 'Payment reversal is missing';
  end if;

  select abs(coalesce(sum(jl.debit - jl.credit), 0)) into v
  from public.journal_lines jl join public.journal_entries je on je.id = jl.entry_id
  where not je.is_reversal and je.reversed_by_id is null;
  if v <> 0 then raise exception 'Live trial balance mismatch: %', v; end if;

  raise exception 'RESULT: PASS partial, full, edited, allocation edit, adjustment reversal, payment cancellation, trial balance';
end $$;
