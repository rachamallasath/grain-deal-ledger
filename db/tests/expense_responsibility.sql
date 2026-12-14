-- Rollback-only checks for freight quantity and Seller/Buyer/Us responsibility.
-- The final RAISE EXCEPTION returns RESULT and rolls back every test row.
do $$
declare
  sup uuid; buy uuid; transporter uuid; com uuid; d uuid; own_truck uuid;
  s record; v numeric;
begin
  select id into com from public.commodities where name = 'Maize';
  if com is null then raise exception 'Starter commodity is missing'; end if;

  insert into public.parties(name) values ('T Responsibility Supplier') returning id into sup;
  insert into public.party_roles values (sup, 'supplier');
  insert into public.parties(name) values ('T Responsibility Buyer') returning id into buy;
  insert into public.party_roles values (buy, 'buyer');
  insert into public.parties(name) values ('T Responsibility Transporter') returning id into transporter;
  insert into public.party_roles values (transporter, 'transporter');

  insert into public.deals(commodity_id, supplier_id, buyer_id, purchase_rate, purchase_rate_unit,
    selling_rate, selling_rate_unit, deal_date)
  values (com, sup, buy, 2000, 'quintal', 3000, 'quintal', '2026-12-01') returning id into d;

  insert into public.deal_trucks(deal_id, vehicle_no, transporter_id, supplier_net_kg, buyer_net_kg,
    freight_rate, freight_rate_unit, paid_by, status)
  values
    (d, 'T-OWN', transporter, 1000, 900, 100, 'quintal', 'us', 'delivered'),
    (d, 'T-SELLER', transporter, 1000, 1000, 100, 'quintal', 'supplier', 'delivered'),
    (d, 'T-BUYER', transporter, 1000, 1000, 100, 'quintal', 'buyer', 'delivered');
  select id into own_truck from public.deal_trucks where deal_id = d and vehicle_no = 'T-OWN';

  insert into public.deal_expenses(deal_id, side, category_id, amount, paid_by)
  values
    (d, 'transport', (select id from public.expense_categories where name = 'Transportation'), 200, 'us'),
    (d, 'transport', (select id from public.expense_categories where name = 'Transportation'), 500, 'supplier'),
    (d, 'transport', (select id from public.expense_categories where name = 'Transportation'), 300, 'buyer');

  select freight_amount into v from public.deal_trucks where id = own_truck;
  if v <> 900 then raise exception 'Unloaded-weight default mismatch: expected 900, got %', v; end if;

  select * into s from public.deal_summary where id = d;
  if s.purchase_amount <> 60000 or s.sales_amount <> 87000 then
    raise exception 'Purchase/sale setup mismatch: %', s;
  end if;
  if s.net_profit <> 25900 then raise exception 'Our-charges profit mismatch: expected 25900, got %', s.net_profit; end if;
  if s.supplier_recovery <> 1500 or s.supplier_balance <> 58500 then
    raise exception 'Seller recovery mismatch: recovery %, balance %', s.supplier_recovery, s.supplier_balance;
  end if;
  if s.buyer_recovery <> 1300 or s.buyer_balance <> 88300 then
    raise exception 'Buyer recovery mismatch: recovery %, balance %', s.buyer_recovery, s.buyer_balance;
  end if;
  if s.freight_total <> 2900 or s.transport_balance <> 2900 then
    raise exception 'Transporter due mismatch: total %, due %', s.freight_total, s.transport_balance;
  end if;

  update public.deal_trucks set freight_qty_kg = 800 where id = own_truck;
  select freight_amount into v from public.deal_trucks where id = own_truck;
  if v <> 800 then raise exception 'Custom freight quantity mismatch: expected 800, got %', v; end if;
  select net_profit, transport_balance into s.net_profit, s.transport_balance from public.deal_summary where id = d;
  if s.net_profit <> 26000 or s.transport_balance <> 2800 then
    raise exception 'Custom quantity totals mismatch: profit %, transporter due %', s.net_profit, s.transport_balance;
  end if;

  select coalesce(sum(jl.debit),0) into v
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.entry_id
  where je.deal_id = d and not je.is_reversal and je.reversed_by_id is null
    and jl.party_id = sup and jl.account_id = public.acct('AP');
  if v <> 1500 then raise exception 'Supplier ledger recovery mismatch: expected 1500, got %', v; end if;

  select coalesce(sum(jl.debit),0) into v
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.entry_id
  where je.deal_id = d and not je.is_reversal and je.reversed_by_id is null
    and jl.party_id = buy and jl.account_id = public.acct('AR');
  if v <> 88300 then raise exception 'Buyer ledger recovery mismatch: expected 88300, got %', v; end if;

  select abs(coalesce(sum(jl.debit - jl.credit),0)) into v
  from public.journal_lines jl
  join public.journal_entries je on je.id = jl.entry_id
  where je.deal_id = d and not je.is_reversal and je.reversed_by_id is null;
  if v <> 0 then raise exception 'Deal trial balance mismatch: %', v; end if;

  raise exception 'RESULT: PASS unloaded default, custom quantity, seller recovery, buyer recovery, profit, transporter due, balanced ledger';
end $$;
