-- truck_summary was built with "t.*", so it froze the truck column list from the day it was created
-- and never picked up freight_rate / freight_rate_unit. Rebuild it so the deal screen can show them.

drop view if exists public.truck_summary;

create view public.truck_summary with (security_invoker = true) as
select t.*,
  p.name as transporter_name,
  case when t.buyer_net_kg is null then null else t.supplier_net_kg - t.buyer_net_kg end as shortage_kg,
  case when t.buyer_net_kg is null or t.supplier_net_kg = 0 then null
       else round((t.supplier_net_kg - t.buyer_net_kg) / t.supplier_net_kg * 100, 3) end as shortage_pct,
  coalesce((select sum(a.amount) from payment_allocations a join payments py on py.id = a.payment_id
            where a.truck_id = t.id and py.status = 'posted'), 0) as freight_paid
from public.deal_trucks t left join public.parties p on p.id = t.transporter_id;
