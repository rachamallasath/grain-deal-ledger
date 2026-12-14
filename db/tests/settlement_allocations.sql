-- Rollback-only: execute through the SQL data tool. RESULT: PASS deliberately rolls everything back.
do $$
declare d record; t record; u record; ids uuid[]; again uuid[]; sid uuid; ref uuid:=gen_random_uuid();
  b numeric; tb numeric; tp numeric; up numeric; p jsonb; fa jsonb; ta jsonb; count_before bigint; v numeric;
begin
  perform generate_sample_data();
  select * into t from truck_summary where payer='us' and freight_amount-freight_paid>=1000 order by id limit 1;
  select * into u from truck_summary where payer='us' and transporter_id=t.transporter_id and id<>t.id and freight_amount-freight_paid>=1000 order by id limit 1;
  select * into d from deal_summary where buyer_balance>=1000 and buyer_id<>t.transporter_id and id<>t.deal_id and id<>u.deal_id order by id limit 1;
  if d.id is null or t.id is null or u.id is null then raise exception 'Missing suitable test fixtures'; end if;
  b:=d.buyer_balance; tp:=t.freight_paid; up:=u.freight_paid;
  select balance into tb from party_balances where id=t.transporter_id;
  p:=jsonb_build_object('from_party_id',d.buyer_id,'to_party_id',t.transporter_id,'amount',1000,'client_ref',ref,'description','Allocation test');
  fa:=jsonb_build_array(jsonb_build_object('deal_id',d.id,'amount',300),jsonb_build_object('deal_id',d.id,'amount',700));
  ta:=jsonb_build_array(jsonb_build_object('deal_id',t.deal_id,'truck_id',t.id,'amount',400),jsonb_build_object('deal_id',u.deal_id,'truck_id',u.id,'amount',600));
  ids:=create_settlement_batch(p,fa,ta);
  if cardinality(ids)<>3 then raise exception 'Expected three balanced allocation segments'; end if;
  select freight_paid into v from truck_summary where id=t.id; if v<>tp+400 then raise exception 'First truck not paid'; end if;
  select freight_paid into v from truck_summary where id=u.id; if v<>up+600 then raise exception 'Second truck not paid'; end if;
  select buyer_balance into v from deal_summary where id=d.id; if v<>b-1000 then raise exception 'Buyer deal balance wrong'; end if;
  select balance into v from party_balances where id=t.transporter_id; if v<>tb+1000 then raise exception 'Transporter master balance wrong'; end if;
  if exists(select 1 from journal_entries j join journal_lines l on l.entry_id=j.id join accounts a on a.id=l.account_id where j.source_id=any(ids) and a.kind in ('cash','bank','financial')) then raise exception 'Cash touched'; end if;
  if exists(select 1 from journal_entries j join journal_lines l on l.entry_id=j.id where j.source_id=any(ids) group by j.id having sum(l.debit-l.credit)<>0) then raise exception 'Unbalanced segment'; end if;
  if not exists(select 1 from deal_ledger where deal_id=t.deal_id and description like '%Receiver truck%') then raise exception 'Truck missing from ledger description'; end if;
  again:=create_settlement_batch(p,fa,ta); if cardinality(again)<>3 then raise exception 'Retry duplicated payment'; end if;
  select count(*) into count_before from party_settlements;
  begin
    perform create_settlement_batch(p||jsonb_build_object('client_ref',gen_random_uuid()),fa,jsonb_build_array(jsonb_build_object('deal_id',t.deal_id,'truck_id',t.id,'amount',400),jsonb_build_object('deal_id',t.deal_id,'truck_id',gen_random_uuid(),'amount',600)));
    raise exception 'Invalid truck accepted';
  exception when others then if sqlerrm='Invalid truck accepted' then raise; end if; end;
  if (select count(*) from party_settlements)<>count_before then raise exception 'Partial batch saved'; end if;
  begin perform create_settlement_batch(p||jsonb_build_object('client_ref',gen_random_uuid()),fa,jsonb_build_array(jsonb_build_object('amount',999)));
    raise exception 'Unequal totals accepted'; exception when others then if sqlerrm='Unequal totals accepted' then raise; end if; end;
  foreach sid in array ids loop perform cancel_settlement(sid,'Test reversal'); end loop;
  select freight_paid into v from truck_summary where id=t.id; if v<>tp then raise exception 'Cancellation failed to restore truck'; end if;
  select buyer_balance into v from deal_summary where id=d.id; if v<>b then raise exception 'Cancellation failed to restore buyer'; end if;
  select balance into v from party_balances where id=t.transporter_id; if v<>tb then raise exception 'Cancellation failed to restore transporter'; end if;
  perform remove_sample_data();
  if exists(select 1 from party_settlements) then raise exception 'Sample removal failed'; end if;
  raise exception 'RESULT: PASS multi-truck allocations, cross-deal ledgers, party balances, no cash, balanced entries, idempotency, atomic rollback, cancellation, sample removal';
end $$;