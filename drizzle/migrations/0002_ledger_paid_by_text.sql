create or replace function public.party_word(_v text) returns text language sql immutable set search_path = public as
$$ select case _v when 'supplier' then 'Seller' when 'buyer' then 'Buyer' else 'Us' end $$;

create or replace function public.sync_deal_postings(_deal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; kg numeric; amt numeric; g record; t record; x record; active boolean; party_acct uuid; lines jsonb;
begin
  select * into d from deals where id = _deal_id;
  if d is null then
    for x in select id from journal_entries where deal_id = _deal_id and not is_reversal and reversed_by_id is null loop
      perform reverse_entry(x.id, 'deal removed');
    end loop;
    return;
  end if;
  active := d.status not in ('draft','cancelled');

  select coalesce(sum(supplier_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled';
  amt := round(kg * rate_per_kg(d.purchase_rate, d.purchase_rate_unit), 2);
  select * into g from gst_split(amt, d.p_gst_applicable, d.p_gst_pct, d.p_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('PURCHASE'), 'debit', g.taxable, 'credit', 0),
    jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0),
    jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)) else '[]'::jsonb end;
  perform sync_entry('purchase', d.id, coalesce(d.purchase_date, d.deal_date), d.id, null,
    'Purchase ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

  select coalesce(sum(buyer_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled' and buyer_net_kg is not null;
  amt := round(kg * rate_per_kg(d.selling_rate, d.selling_rate_unit), 2);
  select * into g from gst_split(amt, d.s_gst_applicable, d.s_gst_pct, d.s_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0),
    jsonb_build_object('account', acct('SALES'), 'debit', 0, 'credit', g.taxable),
    jsonb_build_object('account', acct('GST_OUT'), 'debit', 0, 'credit', g.tax)) else '[]'::jsonb end;
  perform sync_entry('sale', d.id, coalesce(d.delivery_date, d.deal_date), d.id, null,
    'Sale ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

  -- Freight remains payable to the transporter. Seller/buyer responsibility is recovered from that party instead of charged to profit.
  for t in select * from deal_trucks where deal_id = d.id loop
    lines := case when active and t.status <> 'cancelled' and t.freight_amount > 0 and not (t.paid_by = t.payer and t.payer <> 'us') then
      jsonb_build_array(
        case t.paid_by
          when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', t.freight_amount, 'credit', 0)
          when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', t.freight_amount, 'credit', 0)
          else jsonb_build_object('account', acct('FREIGHT'), 'debit', t.freight_amount, 'credit', 0) end,
        case t.payer
          when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', t.freight_amount)
          when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', 0, 'credit', t.freight_amount)
          else jsonb_build_object('account', case when t.transporter_id is null then acct('EXP_PAYABLE') else acct('AP') end,
            'party', t.transporter_id, 'debit', 0, 'credit', t.freight_amount) end)
      else '[]'::jsonb end;
    perform sync_entry('freight', t.id, coalesce(t.loading_date, d.deal_date), d.id, null,
      'Freight ' || t.vehicle_no || ' (' || d.deal_no || ')' || ' – borne by ' || public.party_word(t.paid_by) || ', paid by ' || public.party_word(t.payer), lines);
  end loop;

  -- Other charges follow the same responsibility rule; GST input is claimed only for our own expenses.
  for x in select e.*, c.name as cat from deal_expenses e join expense_categories c on c.id = e.category_id where e.deal_id = d.id loop
    select * into g from gst_split(x.amount, x.gst_applicable, x.gst_pct, x.tax_inclusive);
    party_acct := case when x.payee_party_id is null then acct('EXP_PAYABLE') else acct('AP') end;
    lines := case when active and not (x.paid_by = x.payer and x.payer <> 'us') then
      (case x.paid_by
        when 'supplier' then jsonb_build_array(jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', g.taxable + g.tax, 'credit', 0))
        when 'buyer' then jsonb_build_array(jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0))
        else jsonb_build_array(
          jsonb_build_object('account', case when x.side = 'transport' then acct('FREIGHT') else acct('DIRECT_EXP') end, 'debit', g.taxable, 'credit', 0),
          jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0)) end)
      || jsonb_build_array(case x.payer
        when 'supplier' then jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)
        when 'buyer' then jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', 0, 'credit', g.taxable + g.tax)
        else jsonb_build_object('account', party_acct, 'party', x.payee_party_id, 'debit', 0, 'credit', g.taxable + g.tax) end)
      else '[]'::jsonb end;
    perform sync_entry('expense', x.id, x.expense_date, d.id, null,
      x.cat || ' expense' || coalesce(' – ' || x.description, '') || ' (' || d.deal_no || ')' || ' – borne by ' || public.party_word(x.paid_by) || ', paid by ' || public.party_word(x.payer), lines);
  end loop;
end $$;

select public.sync_deal_postings(id) from public.deals;
