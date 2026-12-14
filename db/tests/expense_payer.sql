-- Rollback-only: cost borne by vs actually paid by.
begin;
do $$
declare d uuid; s0 numeric; b0 numeric; tr0 numeric; s1 numeric; b1 numeric; tr1 numeric; p0 numeric; p1 numeric; cat uuid; diff numeric;
begin
  select id into d from public.deal_summary where status not in ('draft','cancelled') and buyer_balance > 10000 and supplier_balance > 10000 limit 1;
  select supplier_balance, buyer_balance, transport_balance, net_profit into s0,b0,tr0,p0 from public.deal_summary where id=d;
  select id into cat from public.expense_categories where name='Hamali';
  -- borne by buyer, paid by seller: buyer +1000, seller owed +1000 (our payable to seller grows)
  insert into public.deal_expenses(deal_id,side,category_id,amount,paid_by,payer) values (d,'buyer',cat,1000,'buyer','supplier');
  -- borne by us, paid by buyer: buyer -500, profit -500
  insert into public.deal_expenses(deal_id,side,category_id,amount,paid_by,payer) values (d,'buyer',cat,500,'us','buyer');
  -- borne by seller, paid by seller: no effect
  insert into public.deal_expenses(deal_id,side,category_id,amount,paid_by,payer) values (d,'supplier',cat,700,'supplier','supplier');
  select supplier_balance, buyer_balance, transport_balance, net_profit into s1,b1,tr1,p1 from public.deal_summary where id=d;
  if s1 <> s0 + 1000 then raise exception 'seller % vs %', s1, s0; end if;
  if b1 <> b0 + 1000 - 500 then raise exception 'buyer % vs %', b1, b0; end if;
  if p1 <> p0 - 500 then raise exception 'profit % vs %', p1, p0; end if;
  select sum(debit-credit) into diff from public.journal_lines; if diff <> 0 then raise exception 'unbalanced %', diff; end if;
  raise notice 'RESULT: PASS';
end $$;
rollback;
