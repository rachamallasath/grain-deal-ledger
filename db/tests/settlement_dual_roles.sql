-- Rollback-only regression for a buyer or seller who also transports the commodity.
do $$
declare t record; d record; p record; updated record; role_name text; recipient uuid; sid uuid; v numeric;
begin
  perform generate_sample_data();
  select * into t from truck_summary where payer='us' and freight_amount-freight_paid>=100 order by id limit 1;
  select * into d from deal_summary where id=t.deal_id;
  foreach role_name in array array['supplier','buyer'] loop
    recipient:=case when role_name='supplier' then d.supplier_id else d.buyer_id end;
    insert into party_roles(party_id,role) values(recipient,'transporter') on conflict do nothing;
    update deal_trucks set transporter_id=recipient where id=t.id;
    select * into d from deal_summary where id=t.deal_id;
    select * into p from deal_summary where buyer_id<>recipient and id<>d.id and buyer_balance>=100 order by id limit 1;
    if p.id is null then raise exception 'Missing payer deal'; end if;
    sid:=create_settlement(jsonb_build_object('from_party_id',p.buyer_id,'to_party_id',recipient,'from_deal_id',p.id,'to_deal_id',d.id,'to_truck_id',t.id,'amount',100));
    select * into updated from deal_summary where id=d.id;
    if updated.supplier_balance<>d.supplier_balance or updated.buyer_balance<>d.buyer_balance then raise exception 'Freight also settled merchandise for %',role_name; end if;
    if updated.transport_paid<>d.transport_paid+100 or updated.transport_balance<>d.transport_balance-100 then raise exception 'Freight total wrong for %',role_name; end if;
    if not exists(select 1 from journal_entries j join journal_lines l on l.entry_id=j.id where j.source_id=sid and l.party_id=recipient and l.account_id=acct('AP') and l.debit=100) then raise exception 'Wrong transporter account for %',role_name; end if;
    perform cancel_settlement(sid,'Dual role test');
  end loop;
  raise exception 'RESULT: PASS seller/transporter and buyer/transporter: freight only, unchanged merchandise balances, correct AP account, cancellation';
end $$;