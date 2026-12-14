alter table public.deal_trucks
  add column if not exists freight_qty_kg numeric(14,3)
    check (freight_qty_kg is null or freight_qty_kg >= 0);

create or replace function public.truck_freight_from_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.freight_rate is not null then
    new.freight_amount := round(
      new.freight_rate * coalesce(new.freight_qty_kg, new.buyer_net_kg, 0)
      / case when new.freight_rate_unit = 'mt' then 1000.0 else 100.0 end, 2);
  end if;
  return new;
end $$;

update public.deal_trucks
set freight_qty_kg = null
where freight_rate is not null;

create or replace view public.truck_summary with (security_invoker = true) as
select
  t.id, t.deal_id, t.vehicle_no, t.transporter_id, t.driver_name, t.driver_mobile,
  t.lr_no, t.loading_date, t.delivery_date, t.supplier_net_kg, t.buyer_net_kg,
  t.freight_amount, t.status, t.remarks, t.created_at, t.updated_at,
  t.freight_rate, t.freight_rate_unit,
  p.name as transporter_name,
  case when t.buyer_net_kg is null then null else t.supplier_net_kg - t.buyer_net_kg end as shortage_kg,
  case when t.buyer_net_kg is null or t.supplier_net_kg = 0 then null
    else round((t.supplier_net_kg - t.buyer_net_kg) / t.supplier_net_kg * 100, 2) end as shortage_pct,
  coalesce((select sum(a.amount) from payment_allocations a
    join payments py on py.id = a.payment_id
    where a.truck_id = t.id and py.status = 'posted'), 0) as freight_paid,
  t.freight_qty_kg
from public.deal_trucks t
left join public.parties p on p.id = t.transporter_id;
