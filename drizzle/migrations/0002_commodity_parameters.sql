create table public.commodity_parameters (
  id uuid primary key default gen_random_uuid(),
  commodity_id uuid not null references public.commodities(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  unit text,
  required boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index commodity_parameters_name_key on public.commodity_parameters (commodity_id, lower(btrim(name)));
grant select, insert, update, delete on public.commodity_parameters to authenticated;
grant all on public.commodity_parameters to service_role;
alter table public.commodity_parameters enable row level security;
create policy "staff read" on public.commodity_parameters for select to authenticated using ((select public.is_staff()));
create policy "staff insert" on public.commodity_parameters for insert to authenticated with check ((select public.is_staff()));
create policy "staff update" on public.commodity_parameters for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "admin delete" on public.commodity_parameters for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.deal_parameters (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  parameter_id uuid not null references public.commodity_parameters(id) on delete cascade,
  side text not null check (side in ('supplier','buyer')),
  agreed_value text,
  actual_value text,
  updated_at timestamptz not null default now(),
  unique (deal_id, parameter_id, side)
);
create index deal_parameters_parameter_id_idx on public.deal_parameters (parameter_id);
grant select, insert, update, delete on public.deal_parameters to authenticated;
grant all on public.deal_parameters to service_role;
alter table public.deal_parameters enable row level security;
create policy "staff read" on public.deal_parameters for select to authenticated using ((select public.is_staff()));
create policy "staff insert" on public.deal_parameters for insert to authenticated with check ((select public.is_staff()));
create policy "staff update" on public.deal_parameters for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff delete" on public.deal_parameters for delete to authenticated using ((select public.is_staff()));
create trigger deal_parameters_touch before update on public.deal_parameters for each row execute function public.touch_updated_at();