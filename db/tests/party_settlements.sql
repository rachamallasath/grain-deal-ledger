-- Rollback-only check of direct settlements and between-party dues.
-- Run through the SQL data tool or a signed-in session (psql cannot execute the posting functions).
-- It always ends with an exception so nothing is kept: "RESULT: PASS ..." means every check held.
do $$
declare a record; b record; a2 record; b2 record; sid uuid; sid2 uuid; amt numeric := 1000; sb numeric; bb numeric; psup numeric; pbuy numeric; x numeric; cat uuid;
begin
  perform generate_sample_data();
  select * into a from deal_summary where supplier_balance > 5000 and buyer_balance > 5000 order by deal_no limit 1;
  select * into b from deal_summary where buyer_balance > 5000 and id <> a.id and buyer_id <> a.buyer_id and buyer_id <> a.supplier_id order by deal_no limit 1;
  if a.id is null or b.id is null then raise exception 'sample deals not suitable'; end if;
  select balance into psup from party_balances where id = a.supplier_id;
  select balance into pbuy from party_balances where id = b.buyer_id;

  -- another deal's buyer pays this deal's seller
  sid := create_settlement(jsonb_build_object('from_party_id', b.buyer_id, 'to_party_id', a.supplier_id, 'from_deal_id', b.id, 'to_deal_id', a.id, 'amount', amt, 'description', 'test'));
  select * into a2 from deal_summary where id = a.id; select * into b2 from deal_summary where id = b.id;
  if a2.supplier_balance <> a.supplier_balance - amt then raise exception 'seller payable % expected %', a2.supplier_balance, a.supplier_balance - amt; end if;
  if b2.buyer_balance <> b.buyer_balance - amt then raise exception 'buyer receivable % expected %', b2.buyer_balance, b.buyer_balance - amt; end if;
  if a2.net_profit <> a.net_profit or b2.net_profit <> b.net_profit then raise exception 'profit changed'; end if;
  select balance into x from party_balances where id = a.supplier_id; if x <> psup + amt then raise exception 'seller master balance % expected %', x, psup + amt; end if;
  select balance into x from party_balances where id = b.buyer_id; if x <> pbuy - amt then raise exception 'buyer master balance % expected %', x, pbuy - amt; end if;
  select coalesce(sum(debit),0) into x from deal_ledger where deal_id = a.id and txn_type = 'settlement'; if x <> amt then raise exception 'deal A ledger debit %', x; end if;
  select coalesce(sum(credit),0) into x from deal_ledger where deal_id = b.id and txn_type = 'settlement_out'; if x <> amt then raise exception 'deal B ledger credit %', x; end if;
  select coalesce(sum(jl.debit - jl.credit),0) into x from journal_lines jl where account_id = acct('SETTLE'); if x <> 0 then raise exception 'clearing not zero'; end if;

  -- same deal: buyer pays seller directly
  sid2 := create_settlement(jsonb_build_object('from_party_id', a.buyer_id, 'to_party_id', a.supplier_id, 'from_deal_id', a.id, 'to_deal_id', a.id, 'amount', 500));
  select * into a2 from deal_summary where id = a.id;
  if a2.supplier_balance <> a.supplier_balance - amt - 500 or a2.buyer_balance <> a.buyer_balance - 500 then raise exception 'same-deal settlement wrong'; end if;
  if a2.supplier_settled_direct <> amt + 500 or a2.buyer_settled_direct <> 500 then raise exception 'settled-direct columns wrong'; end if;

  -- validation
  begin perform create_settlement(jsonb_build_object('from_party_id', a.buyer_id, 'to_party_id', a.buyer_id, 'amount', 5)); raise exception 'same party accepted';
  exception when others then if sqlerrm = 'same party accepted' then raise; end if; end;
  begin perform cancel_settlement(sid, ' '); raise exception 'blank reason accepted';
  exception when others then if sqlerrm = 'blank reason accepted' then raise; end if; end;

  -- cancelling restores everything
  perform cancel_settlement(sid, 'entered by mistake'); perform cancel_settlement(sid2, 'entered by mistake');
  select * into a2 from deal_summary where id = a.id; select * into b2 from deal_summary where id = b.id;
  if a2.supplier_balance <> a.supplier_balance or a2.buyer_balance <> a.buyer_balance or b2.buyer_balance <> b.buyer_balance then raise exception 'cancel did not restore deal balances'; end if;
  select balance into x from party_balances where id = a.supplier_id; if x <> psup then raise exception 'cancel did not restore seller balance'; end if;

  -- between parties: seller bears a charge the buyer paid
  select id into cat from expense_categories where name = 'Hamali';
  insert into deal_expenses(deal_id, side, category_id, amount, paid_by, payer) values (a.id, 'buyer', cat, 700, 'supplier', 'buyer');
  select amount into x from deal_cross_dues where deal_id = a.id and borne = 'supplier' and payer = 'buyer'; if x is distinct from 700 then raise exception 'cross dues % expected 700', x; end if;

  select coalesce(sum(debit - credit),0) into x from journal_lines; if x <> 0 then raise exception 'ledger unbalanced %', x; end if;
  -- sample removal clears settlements too
  perform create_settlement(jsonb_build_object('from_party_id', a.buyer_id, 'to_party_id', a.supplier_id, 'from_deal_id', a.id, 'to_deal_id', a.id, 'amount', 100));
  perform remove_sample_data();
  if exists(select 1 from party_settlements) or exists(select 1 from journal_entries) then raise exception 'sample removal left records'; end if;
  raise exception 'RESULT: PASS cross-deal settlement, same-deal settlement, master balances, deal ledgers, cancel by reversal, between-party dues, balanced ledger, sample removal';
end $$;
