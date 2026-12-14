-- Freight on a truck is entered as a charge per quintal / metric ton (the deal's purchase rate unit).
-- The truck's freight amount is worked out from its loading weight, so the accounting engine keeps
-- reading deal_trucks.freight_amount exactly as before.

alter table public.deal_trucks
  add column if not exists freight_rate numeric(12,2) check (freight_rate is null or freight_rate >= 0);

create or replace function public.truck_freight_from_rate() returns trigger
language plpgsql security definer set search_path = public as $$
declare ru public.rate_unit;
begin
  if new.freight_rate is not null then
    select d.purchase_rate_unit into ru from public.deals d where d.id = new.deal_id;
    new.freight_amount := round(
      new.freight_rate * coalesce(new.supplier_net_kg, 0)
      / case when ru = 'mt' then 1000.0 else 100.0 end, 2);
  end if;
  return new;
end $$;

drop trigger if exists trucks_freight_rate on public.deal_trucks;
create trigger trucks_freight_rate before insert or update on public.deal_trucks
  for each row execute function public.truck_freight_from_rate();
