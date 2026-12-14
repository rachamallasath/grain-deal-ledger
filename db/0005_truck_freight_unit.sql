-- Each truck carries its own freight charge unit: per quintal or per metric ton.
-- The truck's freight amount is worked out from its loading weight using that unit,
-- so the accounting engine keeps reading deal_trucks.freight_amount exactly as before.

alter table public.deal_trucks
  add column if not exists freight_rate_unit public.rate_unit not null default 'quintal';

create or replace function public.truck_freight_from_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.freight_rate is not null then
    new.freight_amount := round(
      new.freight_rate * coalesce(new.supplier_net_kg, 0)
      / case when new.freight_rate_unit = 'mt' then 1000.0 else 100.0 end, 2);
  end if;
  return new;
end $$;
