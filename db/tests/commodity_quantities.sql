-- Rollback-only regression. RESULT: PASS deliberately leaves no test records.
do $$
declare d record; c uuid; v_deal uuid; truck_id uuid; u text; x record; val numeric;
begin
  select * into d from deals where status<>'cancelled' limit 1;
  if d.id is null then raise exception 'An existing deal is needed only for its supplier/buyer test fixture'; end if;
  foreach u in array array['metre','square_metre','cubic_metre','piece','bag','litre','board foot','kg','quintal','mt'] loop
    insert into commodities(name,quantity_unit) values('Quantity test '||gen_random_uuid(),u) returning id into c;
    insert into deals(commodity_id,supplier_id,buyer_id,purchase_rate,selling_rate,purchase_rate_unit,selling_rate_unit,status,expected_quantity)
      values(c,d.supplier_id,d.buyer_id,20,30,'kg','kg','confirmed',100) returning id into v_deal;
    if weight_unit(u) then
      insert into deal_trucks(deal_id,vehicle_no,supplier_net_kg,buyer_net_kg,status,freight_rate,freight_rate_unit)
      values(v_deal,'UNITTEST',100,90,'delivered',2,'kg') returning id into truck_id;
    else
      insert into deal_trucks(deal_id,vehicle_no,supplier_quantity,buyer_quantity,status,freight_rate,freight_amount)
      values(v_deal,'UNITTEST',100,90,'delivered',null,50) returning id into truck_id;
    end if;
    select * into x from deal_summary where id=v_deal;
    if x.quantity_unit<>u or x.purchase_amount<>2000 or x.sales_amount<>2700 then raise exception 'Quantity/rate calculation failed for %: %, %',u,x.purchase_amount,x.sales_amount; end if;
    if not weight_unit(u) and (x.loaded_kg<>0 or x.delivered_kg<>0 or x.loaded_quantity<>100 or x.delivered_quantity<>90 or x.shortage_quantity<>10 or x.net_profit<>650) then raise exception 'Non-weight quantity treated as kilograms for %',u; end if;
    if weight_unit(u) then select freight_amount into val from deal_trucks where id=truck_id; if val<>180 then raise exception 'kg freight rate wrong'; end if; end if;
    select sum(l.debit) into val from journal_lines l join journal_entries j on j.id=l.entry_id where j.deal_id=v_deal and j.source_type='purchase' and j.reversed_by_id is null and not j.is_reversal;
    if val<>2000 then raise exception 'Purchase ledger differs from summary'; end if;
    update commodities set quantity_unit='piece' where id=c;
    select quantity_unit into u from deals where id=v_deal;
    if u<>x.quantity_unit then raise exception 'Settings reinterpreted an existing deal'; end if;
    begin update deals set quantity_unit='other test unit' where id=v_deal; raise exception 'Unit change accepted with trucks';
      exception when others then if sqlerrm='Unit change accepted with trucks' then raise; end if; end;
    if exists(select 1 from journal_lines l join journal_entries j on j.id=l.entry_id where j.deal_id=v_deal group by j.id having sum(l.debit-l.credit)<>0) then raise exception 'Ledger unbalanced'; end if;
  end loop;
  raise exception 'RESULT: PASS metre, area, volume, counts, custom units, weight conversions, quantity-times-rate, freight, ledger balances, immutable deal units';
end $$;