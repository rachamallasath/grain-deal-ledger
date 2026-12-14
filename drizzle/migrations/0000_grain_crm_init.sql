-- ===== ENUMS =====
create type public.app_role as enum ('admin','employee');
create type public.party_role as enum ('supplier','buyer','transporter','other');
create type public.rate_unit as enum ('quintal','mt');
create type public.deal_status as enum ('draft','confirmed','loading','in_transit','partially_delivered','delivered','completed','cancelled');
create type public.truck_status as enum ('pending_loading','loaded','in_transit','delivered','cancelled');
create type public.payment_type as enum ('supplier_payment','buyer_receipt','transporter_payment','other_payment','other_receipt');
create type public.payment_mode as enum ('cash','bank_transfer','upi','cheque','other');
create type public.expense_side as enum ('supplier','buyer','transport','other');
create type public.gst_type as enum ('intra','inter');
create type public.balance_type as enum ('dr','cr');
create type public.account_kind as enum ('cash','bank','financial','purchase','sales','expense','freight','payable','receivable','tax','equity');

-- ===== USERS =====
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique(user_id, role)
);
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.user_roles where user_id=_user_id and role=_role) $$;
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.user_roles where user_id=auth.uid()) $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles(id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email);
  if not exists (select 1 from public.user_roles where role='admin') then
    insert into public.user_roles(user_id, role) values (new.id,'admin');
  else
    insert into public.user_roles(user_id, role) values (new.id,'employee');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as
$$ begin new.updated_at = now(); return new; end $$;

-- ===== MASTERS =====
create table public.commodities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  hsn_code text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.commodities(name, hsn_code) values ('Maize','1005'),('Paddy','1006');

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name))>0),
  contact_person text, mobile text, alt_mobile text, address text, city text, state text,
  gstin text, pan text,
  opening_balance numeric(16,2) not null default 0 check (opening_balance>=0),
  opening_balance_type public.balance_type not null default 'dr',
  bank_details text, notes text,
  active boolean not null default true,
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.parties(name);
create trigger parties_touch before update on public.parties for each row execute function public.touch_updated_at();

create table public.party_roles (
  party_id uuid not null references public.parties(id) on delete cascade,
  role public.party_role not null,
  primary key (party_id, role)
);
create index on public.party_roles(role);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  kind public.account_kind not null,
  is_system boolean not null default false,
  bank_name text, account_number text, ifsc text,
  opening_balance numeric(16,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.accounts(code,name,kind,is_system) values
 ('CASH','Cash in Hand','cash',true),
 ('PURCHASE','Purchase Account','purchase',true),
 ('SALES','Sales Revenue','sales',true),
 ('FREIGHT','Transportation Expense','freight',true),
 ('DIRECT_EXP','Direct Expenses','expense',true),
 ('AP','Accounts Payable','payable',true),
 ('AR','Accounts Receivable','receivable',true),
 ('EXP_PAYABLE','Expenses Payable (no party)','payable',true),
 ('GST_IN','GST Input','tax',true),
 ('GST_OUT','GST Output','tax',true),
 ('OPENING','Opening Balance Equity','equity',true);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_system boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.expense_categories(name,is_system) values
 ('Loading',true),('Unloading',true),('Labour',true),('Hamali',true),('Weighbridge',true),
 ('Commission',true),('Transportation',true),('Miscellaneous',true);

-- ===== DEALS =====
create table public.number_counters (
  scope text primary key,
  last_value bigint not null default 0
);

create or replace function public.fy_label(d date) returns text language sql immutable as $$
  select case when extract(month from d) >= 4
    then extract(year from d)::int || '-' || lpad(((extract(year from d)::int + 1) % 100)::text,2,'0')
    else (extract(year from d)::int - 1) || '-' || lpad((extract(year from d)::int % 100)::text,2,'0') end
$$;

create or replace function public.next_number(_prefix text, _d date) returns text
language plpgsql security definer set search_path = public as $$
declare v bigint; s text := _prefix || '/' || public.fy_label(_d);
begin
  insert into public.number_counters(scope,last_value) values (s,1)
  on conflict (scope) do update set last_value = number_counters.last_value + 1
  returning last_value into v;
  return s || '/' || lpad(v::text,6,'0');
end $$;
revoke execute on function public.next_number(text,date) from public, anon, authenticated;

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  deal_no text unique,
  deal_date date not null default current_date,
  commodity_id uuid not null references public.commodities(id),
  supplier_id uuid not null references public.parties(id),
  buyer_id uuid not null references public.parties(id),
  purchase_rate numeric(14,2) not null check (purchase_rate >= 0),
  purchase_rate_unit public.rate_unit not null default 'quintal',
  selling_rate numeric(14,2) not null check (selling_rate >= 0),
  selling_rate_unit public.rate_unit not null default 'quintal',
  loading_location text, delivery_location text,
  expected_qty_kg numeric(14,3) check (expected_qty_kg is null or expected_qty_kg >= 0),
  expected_delivery_date date,
  purchase_date date, delivery_date date,
  supplier_payment_terms text, buyer_payment_terms text,
  remarks text,
  status public.deal_status not null default 'confirmed',
  is_finalized boolean not null default false,
  -- purchase GST
  p_gst_applicable boolean not null default false,
  p_gst_pct numeric(5,2) not null default 0 check (p_gst_pct between 0 and 100),
  p_gst_type public.gst_type not null default 'intra',
  p_tax_inclusive boolean not null default false,
  p_hsn text, p_invoice_no text, p_invoice_date date,
  -- sales GST
  s_gst_applicable boolean not null default false,
  s_gst_pct numeric(5,2) not null default 0 check (s_gst_pct between 0 and 100),
  s_gst_type public.gst_type not null default 'intra',
  s_tax_inclusive boolean not null default false,
  s_hsn text, s_invoice_no text, s_invoice_date date,
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.deals(deal_date desc);
create index on public.deals(supplier_id);
create index on public.deals(buyer_id);
create index on public.deals(commodity_id);
create index on public.deals(status);

create or replace function public.deals_before_ins() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.deal_no is null then new.deal_no := public.next_number('DL', new.deal_date); end if;
  if not exists(select 1 from party_roles where party_id=new.supplier_id and role='supplier') then
    raise exception 'Selected supplier does not have the Supplier role'; end if;
  if not exists(select 1 from party_roles where party_id=new.buyer_id and role='buyer') then
    raise exception 'Selected buyer does not have the Buyer role'; end if;
  return new;
end $$;
create trigger deals_bi before insert on public.deals for each row execute function public.deals_before_ins();
create trigger deals_touch before update on public.deals for each row execute function public.touch_updated_at();

create table public.deal_trucks (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  vehicle_no text not null check (length(trim(vehicle_no))>0),
  transporter_id uuid references public.parties(id),
  driver_name text, driver_mobile text, lr_no text,
  loading_date date, delivery_date date,
  supplier_net_kg numeric(14,3) not null default 0 check (supplier_net_kg >= 0),
  buyer_net_kg numeric(14,3) check (buyer_net_kg is null or buyer_net_kg >= 0),
  freight_amount numeric(16,2) not null default 0 check (freight_amount >= 0),
  status public.truck_status not null default 'pending_loading',
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.deal_trucks(deal_id);
create index on public.deal_trucks(transporter_id);
create trigger trucks_touch before update on public.deal_trucks for each row execute function public.touch_updated_at();

create table public.deal_expenses (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  side public.expense_side not null default 'supplier',
  category_id uuid not null references public.expense_categories(id),
  payee_party_id uuid references public.parties(id),
  expense_date date not null default current_date,
  description text,
  amount numeric(16,2) not null check (amount > 0),
  gst_applicable boolean not null default false,
  gst_pct numeric(5,2) not null default 0 check (gst_pct between 0 and 100),
  gst_type public.gst_type not null default 'intra',
  tax_inclusive boolean not null default false,
  invoice_no text, invoice_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.deal_expenses(deal_id);
create index on public.deal_expenses(category_id);
create index on public.deal_expenses(payee_party_id);
create trigger exp_touch before update on public.deal_expenses for each row execute function public.touch_updated_at();

-- ===== ACCOUNTING =====
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_no text unique,
  payment_date date not null default current_date,
  payment_type public.payment_type not null,
  party_id uuid not null references public.parties(id),
  amount numeric(16,2) not null check (amount > 0),
  mode public.payment_mode not null default 'cash',
  account_id uuid not null references public.accounts(id),
  upi_ref text, bank_ref text, remarks text,
  client_ref uuid unique,
  status text not null default 'posted' check (status in ('posted','cancelled')),
  cancelled_at timestamptz, cancel_reason text,
  is_sample boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.payments(payment_date desc);
create index on public.payments(party_id);
create index on public.payments(account_id);

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  deal_id uuid not null references public.deals(id),
  truck_id uuid references public.deal_trucks(id) on delete set null,
  amount numeric(16,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique(payment_id, deal_id, truck_id)
);
create index on public.payment_allocations(deal_id);
create index on public.payment_allocations(truck_id);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_no text unique,
  entry_date date not null,
  source_type text not null,
  source_id uuid not null,
  deal_id uuid references public.deals(id),
  payment_id uuid references public.payments(id),
  description text,
  amount numeric(16,2) not null default 0,
  is_reversal boolean not null default false,
  reverses_id uuid references public.journal_entries(id),
  reversed_by_id uuid references public.journal_entries(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
-- only one live (non-reversed, non-reversal) entry per source: prevents duplicate posting
create unique index journal_one_live_per_source on public.journal_entries(source_type, source_id)
  where (not is_reversal and reversed_by_id is null);
create index on public.journal_entries(deal_id);
create index on public.journal_entries(payment_id);
create index on public.journal_entries(entry_date);

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.journal_entries(id) on delete restrict,
  account_id uuid not null references public.accounts(id),
  party_id uuid references public.parties(id),
  debit numeric(16,2) not null default 0 check (debit >= 0),
  credit numeric(16,2) not null default 0 check (credit >= 0),
  memo text,
  check (debit = 0 or credit = 0)
);
create index on public.journal_lines(entry_id);
create index on public.journal_lines(account_id);
create index on public.journal_lines(party_id);

-- cash/bank movements view-backed table: one row per real money movement
create view public.account_transactions with (security_invoker = true) as
select jl.id, je.entry_date as txn_date, jl.account_id, a.name as account_name, a.kind as account_kind,
  je.id as entry_id, je.entry_no, je.payment_id, je.source_type, je.description, jl.party_id,
  jl.debit as inflow, jl.credit as outflow
from public.journal_lines jl
join public.journal_entries je on je.id = jl.entry_id
join public.accounts a on a.id = jl.account_id
where a.kind in ('cash','bank','financial');

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null check (doc_type in ('purchase_bill','sales_bill','lr_bilty','weighbridge_slip','transport_bill','payment_receipt','other')),
  file_path text not null unique,
  file_name text not null,
  deal_id uuid references public.deals(id) on delete cascade,
  truck_id uuid references public.deal_trucks(id) on delete cascade,
  party_id uuid references public.parties(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete cascade,
  expense_id uuid references public.deal_expenses(id) on delete cascade,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.documents(deal_id);
create index on public.documents(truck_id);
create index on public.documents(party_id);
create index on public.documents(payment_id);
create index on public.documents(expense_id);

create table public.audit_log (
  id bigserial primary key,
  table_name text not null,
  row_id uuid,
  action text not null,
  old_data jsonb, new_data jsonb,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.audit_log(table_name, row_id);
-- ===== HELPERS =====
create or replace function public.rate_per_kg(_rate numeric, _unit public.rate_unit) returns numeric
language sql immutable as $$ select _rate / case when _unit = 'quintal' then 100 else 1000 end $$;

-- returns taxable and tax for an amount given gst flags
create or replace function public.gst_split(_amount numeric, _applicable boolean, _pct numeric, _inclusive boolean,
  out taxable numeric, out tax numeric) language sql immutable as $$
  select
    case when not _applicable or _pct = 0 then round(_amount,2)
         when _inclusive then round(_amount / (1 + _pct/100), 2) else round(_amount,2) end,
    case when not _applicable or _pct = 0 then 0
         when _inclusive then round(_amount,2) - round(_amount / (1 + _pct/100), 2)
         else round(_amount * _pct / 100, 2) end
$$;

create or replace function public.acct(_code text) returns uuid language sql stable security definer set search_path = public as
$$ select id from public.accounts where code = _code $$;

create or replace function public.can_post() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.role(), '') in ('', 'service_role') or public.is_staff()
$$;

-- ===== JOURNAL CORE =====
create or replace function public.reverse_entry(_entry_id uuid, _reason text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare e record; rid uuid;
begin
  select * into e from journal_entries where id = _entry_id for update;
  if e is null or e.is_reversal or e.reversed_by_id is not null then return null; end if;
  insert into journal_entries(entry_no, entry_date, source_type, source_id, deal_id, payment_id, description, amount, is_reversal, reverses_id)
  values (next_number('JV', current_date), current_date, e.source_type, e.source_id, e.deal_id, e.payment_id,
          'Reversal of ' || e.entry_no || coalesce(' – ' || _reason, ''), e.amount, true, e.id)
  returning id into rid;
  insert into journal_lines(entry_id, account_id, party_id, debit, credit, memo)
  select rid, account_id, party_id, credit, debit, 'Reversal' from journal_lines where entry_id = e.id;
  perform set_config('app.allow_journal_update','on',true);
  update journal_entries set reversed_by_id = rid where id = e.id;
  perform set_config('app.allow_journal_update','off',true);
  return rid;
end $$;

-- lines: [{"account": uuid, "party": uuid|null, "debit": n, "credit": n, "memo": text}]
create or replace function public.sync_entry(_source_type text, _source_id uuid, _date date, _deal uuid, _payment uuid,
  _desc text, _lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare live record; want text; have text; dr numeric; cr numeric; eid uuid; l jsonb;
begin
  select coalesce(sum((x->>'debit')::numeric),0), coalesce(sum((x->>'credit')::numeric),0)
    into dr, cr from jsonb_array_elements(coalesce(_lines,'[]'::jsonb)) x
    where coalesce((x->>'debit')::numeric,0) > 0 or coalesce((x->>'credit')::numeric,0) > 0;
  if dr <> cr then raise exception 'Unbalanced journal for % %: debit % credit %', _source_type, _source_id, dr, cr; end if;

  select string_agg(k, '|' order by k) into want from (
    select (x->>'account') || ':' || coalesce(nullif(x->>'party',''),'-') || ':' || round(coalesce((x->>'debit')::numeric,0),2)::text || ':' || round(coalesce((x->>'credit')::numeric,0),2)::text as k
    from jsonb_array_elements(coalesce(_lines,'[]'::jsonb)) x
    where coalesce((x->>'debit')::numeric,0) > 0 or coalesce((x->>'credit')::numeric,0) > 0) q;

  select * into live from journal_entries where source_type = _source_type and source_id = _source_id
    and not is_reversal and reversed_by_id is null for update;
  if live.id is not null then
    select string_agg(k, '|' order by k) into have from (
      select account_id::text || ':' || coalesce(party_id::text,'-') || ':' || debit::text || ':' || credit::text as k
      from journal_lines where entry_id = live.id) q;
    if have is not distinct from want and live.entry_date = _date then return live.id; end if;
    perform reverse_entry(live.id, 'amended');
  end if;
  if dr = 0 then return null; end if;

  insert into journal_entries(entry_no, entry_date, source_type, source_id, deal_id, payment_id, description, amount)
  values (next_number('JV', _date), _date, _source_type, _source_id, _deal, _payment, _desc, dr) returning id into eid;
  for l in select * from jsonb_array_elements(_lines) loop
    if coalesce((l->>'debit')::numeric,0) > 0 or coalesce((l->>'credit')::numeric,0) > 0 then
      insert into journal_lines(entry_id, account_id, party_id, debit, credit, memo)
      values (eid, (l->>'account')::uuid, nullif(l->>'party','')::uuid,
              round(coalesce((l->>'debit')::numeric,0),2), round(coalesce((l->>'credit')::numeric,0),2), l->>'memo');
    end if;
  end loop;
  return eid;
end $$;

-- immutability of posted entries
create or replace function public.guard_journal() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'journal_lines' then raise exception 'Posted journal lines cannot be changed; use a reversal'; end if;
  if tg_op = 'DELETE' then raise exception 'Posted journal entries cannot be deleted; use a reversal'; end if;
  if coalesce(current_setting('app.allow_journal_update', true),'off') <> 'on' then
    raise exception 'Posted journal entries cannot be edited; use a reversal'; end if;
  return new;
end $$;
create trigger journal_lines_guard before update or delete on public.journal_lines for each row execute function public.guard_journal();
create trigger journal_entries_guard before update or delete on public.journal_entries for each row execute function public.guard_journal();

-- ===== DEAL POSTING =====
create or replace function public.sync_deal_postings(_deal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; kg numeric; amt numeric; g record; t record; x record; active boolean; party_acct uuid; lines jsonb;
begin
  select * into d from deals where id = _deal_id;
  if d is null then
    -- deal deleted: reverse anything still live
    for x in select id from journal_entries where deal_id = _deal_id and not is_reversal and reversed_by_id is null loop
      perform reverse_entry(x.id, 'deal removed'); end loop;
    return;
  end if;
  active := d.status not in ('draft','cancelled');

  -- PURCHASE: Dr Purchase (+GST input) / Cr Supplier payable
  select coalesce(sum(supplier_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled';
  amt := round(kg * rate_per_kg(d.purchase_rate, d.purchase_rate_unit), 2);
  select * into g from gst_split(amt, d.p_gst_applicable, d.p_gst_pct, d.p_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('PURCHASE'), 'debit', g.taxable, 'credit', 0),
    jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0),
    jsonb_build_object('account', acct('AP'), 'party', d.supplier_id, 'debit', 0, 'credit', g.taxable + g.tax)) else '[]'::jsonb end;
  perform sync_entry('purchase', d.id, coalesce(d.purchase_date, d.deal_date), d.id, null,
    'Purchase ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

  -- SALES: Dr Buyer receivable / Cr Sales (+GST output)
  select coalesce(sum(buyer_net_kg),0) into kg from deal_trucks where deal_id = d.id and status <> 'cancelled' and buyer_net_kg is not null;
  amt := round(kg * rate_per_kg(d.selling_rate, d.selling_rate_unit), 2);
  select * into g from gst_split(amt, d.s_gst_applicable, d.s_gst_pct, d.s_tax_inclusive);
  lines := case when active then jsonb_build_array(
    jsonb_build_object('account', acct('AR'), 'party', d.buyer_id, 'debit', g.taxable + g.tax, 'credit', 0),
    jsonb_build_object('account', acct('SALES'), 'debit', 0, 'credit', g.taxable),
    jsonb_build_object('account', acct('GST_OUT'), 'debit', 0, 'credit', g.tax)) else '[]'::jsonb end;
  perform sync_entry('sale', d.id, coalesce(d.delivery_date, d.deal_date), d.id, null,
    'Sale ' || d.deal_no || ' – ' || round(kg/100,3) || ' Qtl', lines);

  -- FREIGHT per truck: Dr Transportation expense / Cr Transporter payable
  for t in select * from deal_trucks where deal_id = d.id loop
    lines := case when active and t.status <> 'cancelled' and t.freight_amount > 0 then jsonb_build_array(
      jsonb_build_object('account', acct('FREIGHT'), 'debit', t.freight_amount, 'credit', 0),
      jsonb_build_object('account', case when t.transporter_id is null then acct('EXP_PAYABLE') else acct('AP') end,
        'party', t.transporter_id, 'debit', 0, 'credit', t.freight_amount)) else '[]'::jsonb end;
    perform sync_entry('freight', t.id, coalesce(t.loading_date, d.deal_date), d.id, null,
      'Freight ' || t.vehicle_no || ' (' || d.deal_no || ')', lines);
  end loop;

  -- EXPENSES: Dr Direct expense (+GST input) / Cr payee payable
  for x in select e.*, c.name as cat from deal_expenses e join expense_categories c on c.id = e.category_id where e.deal_id = d.id loop
    select * into g from gst_split(x.amount, x.gst_applicable, x.gst_pct, x.tax_inclusive);
    party_acct := case when x.payee_party_id is null then acct('EXP_PAYABLE') else acct('AP') end;
    lines := case when active then jsonb_build_array(
      jsonb_build_object('account', case when x.side = 'transport' then acct('FREIGHT') else acct('DIRECT_EXP') end, 'debit', g.taxable, 'credit', 0),
      jsonb_build_object('account', acct('GST_IN'), 'debit', g.tax, 'credit', 0),
      jsonb_build_object('account', party_acct, 'party', x.payee_party_id, 'debit', 0, 'credit', g.taxable + g.tax)) else '[]'::jsonb end;
    perform sync_entry('expense', x.id, x.expense_date, d.id, null,
      x.cat || ' expense' || coalesce(' – ' || x.description, '') || ' (' || d.deal_no || ')', lines);
  end loop;
end $$;

-- auto operational status from truck progress
create or replace function public.refresh_deal_status(_deal_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; n int; n_del int; n_tr int; n_ld int; ns public.deal_status;
begin
  select * into d from deals where id = _deal_id;
  if d is null or d.status in ('draft','completed','cancelled') then return; end if;
  select count(*), count(*) filter (where status='delivered'), count(*) filter (where status='in_transit'),
         count(*) filter (where status='loaded')
    into n, n_del, n_tr, n_ld from deal_trucks where deal_id = _deal_id and status <> 'cancelled';
  if n = 0 then return; end if;
  ns := case when n_del = n then 'delivered' when n_del > 0 then 'partially_delivered'
             when n_tr > 0 then 'in_transit' when n_ld > 0 then 'loading' else d.status end;
  if ns <> d.status then update deals set status = ns where id = _deal_id; end if;
end $$;

create or replace function public.trg_deal_child_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare did uuid;
begin
  did := case when tg_op = 'DELETE' then old.deal_id else new.deal_id end;
  if tg_table_name = 'deal_trucks' then perform refresh_deal_status(did); end if;
  if tg_op = 'DELETE' then
    perform sync_entry(case when tg_table_name='deal_trucks' then 'freight' else 'expense' end, old.id, current_date, did, null, 'removed', '[]'::jsonb);
  end if;
  perform sync_deal_postings(did);
  return null;
end $$;
create trigger trucks_post after insert or update or delete on public.deal_trucks for each row execute function public.trg_deal_child_changed();
create trigger expenses_post after insert or update or delete on public.deal_expenses for each row execute function public.trg_deal_child_changed();

create or replace function public.trg_deal_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform sync_deal_postings(new.id); return null; end $$;
create trigger deals_post after insert or update on public.deals for each row execute function public.trg_deal_changed();

create or replace function public.trg_deal_before_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from journal_entries where deal_id = old.id) or exists(select 1 from payment_allocations where deal_id = old.id) then
    raise exception 'This deal has accounting history. Cancel it instead of deleting.';
  end if;
  return old;
end $$;
create trigger deals_bd before delete on public.deals for each row execute function public.trg_deal_before_delete();

-- ===== OPENING BALANCES =====
create or replace function public.trg_party_opening() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform sync_entry('opening', new.id, date '2000-04-01', null, null, 'Opening balance – ' || new.name,
    case when new.opening_balance_type = 'dr' then jsonb_build_array(
      jsonb_build_object('account', acct('AR'), 'party', new.id, 'debit', new.opening_balance, 'credit', 0),
      jsonb_build_object('account', acct('OPENING'), 'debit', 0, 'credit', new.opening_balance))
    else jsonb_build_array(
      jsonb_build_object('account', acct('OPENING'), 'debit', new.opening_balance, 'credit', 0),
      jsonb_build_object('account', acct('AP'), 'party', new.id, 'debit', 0, 'credit', new.opening_balance)) end);
  return null;
end $$;
create trigger parties_opening after insert or update of opening_balance, opening_balance_type on public.parties
  for each row execute function public.trg_party_opening();

create or replace function public.trg_account_opening() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('cash','bank','financial') then
    perform sync_entry('account_opening', new.id, date '2000-04-01', null, null, 'Opening balance – ' || new.name,
      jsonb_build_array(
        jsonb_build_object('account', new.id, 'debit', greatest(new.opening_balance,0), 'credit', greatest(-new.opening_balance,0)),
        jsonb_build_object('account', acct('OPENING'), 'debit', greatest(-new.opening_balance,0), 'credit', greatest(new.opening_balance,0))));
  end if;
  return null;
end $$;
create trigger accounts_opening after insert or update of opening_balance on public.accounts
  for each row execute function public.trg_account_opening();

create or replace function public.trg_account_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if old.is_system and (new.code is distinct from old.code or new.kind is distinct from old.kind or new.is_system <> old.is_system) then
    raise exception 'System accounts cannot be changed'; end if;
  if tg_op = 'UPDATE' and new.kind <> old.kind then raise exception 'Account type cannot be changed'; end if;
  return new;
end $$;
create trigger accounts_guard before update on public.accounts for each row execute function public.trg_account_guard();

-- ===== PAYMENTS =====
create or replace function public.create_payment(_payment jsonb, _allocations jsonb default '[]'::jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.payments; acc record; need_role public.party_role; alloc jsonb; total numeric := 0; d record; incoming boolean; pid uuid; party_acct uuid; existing uuid;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if (_payment->>'client_ref') is not null then
    select id into existing from payments where client_ref = (_payment->>'client_ref')::uuid;
    if existing is not null then return existing; end if; -- idempotent: never post twice
  end if;
  p.payment_type := (_payment->>'payment_type')::public.payment_type;
  p.party_id := (_payment->>'party_id')::uuid;
  p.amount := round((_payment->>'amount')::numeric, 2);
  p.account_id := (_payment->>'account_id')::uuid;
  p.payment_date := coalesce((_payment->>'payment_date')::date, current_date);
  if p.amount is null or p.amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  select * into acc from accounts where id = p.account_id;
  if acc is null or acc.kind not in ('cash','bank','financial') or not acc.active then raise exception 'Choose a valid cash or bank account'; end if;
  need_role := case p.payment_type when 'supplier_payment' then 'supplier' when 'buyer_receipt' then 'buyer'
                 when 'transporter_payment' then 'transporter' else null end;
  if need_role is not null and not exists(select 1 from party_roles where party_id = p.party_id and role = need_role) then
    raise exception 'This party is not set up as a %', need_role; end if;
  incoming := p.payment_type in ('buyer_receipt','other_receipt');

  for alloc in select * from jsonb_array_elements(coalesce(_allocations,'[]'::jsonb)) loop
    if coalesce((alloc->>'amount')::numeric,0) <= 0 then raise exception 'Allocation amounts must be positive'; end if;
    select * into d from deals where id = (alloc->>'deal_id')::uuid;
    if d is null then raise exception 'Deal not found for allocation'; end if;
    if p.payment_type = 'supplier_payment' and d.supplier_id <> p.party_id then raise exception 'Deal % does not belong to this supplier', d.deal_no; end if;
    if p.payment_type = 'buyer_receipt' and d.buyer_id <> p.party_id then raise exception 'Deal % does not belong to this buyer', d.deal_no; end if;
    if p.payment_type = 'transporter_payment' and not exists(select 1 from deal_trucks where deal_id = d.id and transporter_id = p.party_id) then
      raise exception 'Party is not a transporter on deal %', d.deal_no; end if;
    total := total + (alloc->>'amount')::numeric;
  end loop;
  if total > p.amount then raise exception 'Allocated total (%) exceeds payment amount (%)', total, p.amount; end if;

  insert into payments(payment_no, payment_date, payment_type, party_id, amount, mode, account_id, upi_ref, bank_ref, remarks, client_ref, is_sample)
  values (next_number(case when incoming then 'RC' else 'PY' end, p.payment_date), p.payment_date, p.payment_type, p.party_id, p.amount,
    coalesce((_payment->>'mode')::public.payment_mode,'cash'), p.account_id, _payment->>'upi_ref', _payment->>'bank_ref', _payment->>'remarks',
    (_payment->>'client_ref')::uuid, coalesce((_payment->>'is_sample')::boolean,false))
  returning id into pid;

  insert into payment_allocations(payment_id, deal_id, truck_id, amount)
  select pid, (a->>'deal_id')::uuid, nullif(a->>'truck_id','')::uuid, round((a->>'amount')::numeric,2)
  from jsonb_array_elements(coalesce(_allocations,'[]'::jsonb)) a;

  -- one real money movement, regardless of allocation count
  party_acct := case when incoming then acct('AR') else acct('AP') end;
  perform sync_entry('payment', pid, p.payment_date, null, pid,
    initcap(replace(p.payment_type::text,'_',' ')) || ' – ' || (select name from parties where id = p.party_id),
    case when incoming then jsonb_build_array(
      jsonb_build_object('account', p.account_id, 'debit', p.amount, 'credit', 0),
      jsonb_build_object('account', party_acct, 'party', p.party_id, 'debit', 0, 'credit', p.amount))
    else jsonb_build_array(
      jsonb_build_object('account', party_acct, 'party', p.party_id, 'debit', p.amount, 'credit', 0),
      jsonb_build_object('account', p.account_id, 'debit', 0, 'credit', p.amount)) end);
  return pid;
end $$;

create or replace function public.cancel_payment(_payment_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e uuid;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'A reason is required to cancel a payment'; end if;
  update payments set status = 'cancelled', cancelled_at = now(), cancel_reason = _reason
    where id = _payment_id and status = 'posted';
  if not found then raise exception 'Payment not found or already cancelled'; end if;
  for e in select id from journal_entries where payment_id = _payment_id and source_type = 'payment' and not is_reversal and reversed_by_id is null loop
    perform reverse_entry(e, 'payment cancelled: ' || _reason);
  end loop;
end $$;

create or replace function public.allocate_payment(_payment_id uuid, _allocations jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare p record; alloc jsonb; d record; total numeric := 0;
begin
  if not can_post() then raise exception 'Not authorised'; end if;
  select * into p from payments where id = _payment_id and status = 'posted' for update;
  if p is null then raise exception 'Payment not found'; end if;
  for alloc in select * from jsonb_array_elements(coalesce(_allocations,'[]'::jsonb)) loop
    if coalesce((alloc->>'amount')::numeric,0) <= 0 then raise exception 'Allocation amounts must be positive'; end if;
    select * into d from deals where id = (alloc->>'deal_id')::uuid;
    if d is null then raise exception 'Deal not found'; end if;
    if p.payment_type = 'supplier_payment' and d.supplier_id <> p.party_id then raise exception 'Deal % does not belong to this supplier', d.deal_no; end if;
    if p.payment_type = 'buyer_receipt' and d.buyer_id <> p.party_id then raise exception 'Deal % does not belong to this buyer', d.deal_no; end if;
    total := total + (alloc->>'amount')::numeric;
  end loop;
  if total > p.amount then raise exception 'Allocated total exceeds payment amount'; end if;
  -- allocations are memo-only links; replacing them never touches cash/bank postings
  delete from payment_allocations where payment_id = _payment_id;
  insert into payment_allocations(payment_id, deal_id, truck_id, amount)
  select _payment_id, (a->>'deal_id')::uuid, nullif(a->>'truck_id','')::uuid, round((a->>'amount')::numeric,2)
  from jsonb_array_elements(coalesce(_allocations,'[]'::jsonb)) a;
end $$;

-- ===== AUDIT =====
create or replace function public.trg_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log(table_name, row_id, action, old_data, new_data)
  values (tg_table_name, coalesce((case when tg_op='DELETE' then old.id else new.id end), null), tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
create trigger audit_deals after insert or update or delete on public.deals for each row execute function public.trg_audit();
create trigger audit_trucks after insert or update or delete on public.deal_trucks for each row execute function public.trg_audit();
create trigger audit_expenses after insert or update or delete on public.deal_expenses for each row execute function public.trg_audit();
create trigger audit_payments after insert or update or delete on public.payments for each row execute function public.trg_audit();
create trigger audit_parties after insert or update or delete on public.parties for each row execute function public.trg_audit();
create trigger audit_accounts after insert or update or delete on public.accounts for each row execute function public.trg_audit();

-- ===== SAMPLE DATA REMOVAL =====
create or replace function public.remove_sample_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (coalesce(auth.role(),'') in ('','service_role') or has_role(auth.uid(),'admin')) then raise exception 'Only admins can remove sample data'; end if;
  perform set_config('app.allow_journal_update','on',true);
  alter table journal_lines disable trigger journal_lines_guard;
  alter table journal_entries disable trigger journal_entries_guard;
  delete from journal_lines where entry_id in (select id from journal_entries where
    deal_id in (select id from deals where is_sample) or payment_id in (select id from payments where is_sample)
    or (source_type='opening' and source_id in (select id from parties where is_sample)));
  update journal_entries set reversed_by_id = null, reverses_id = null where
    deal_id in (select id from deals where is_sample) or payment_id in (select id from payments where is_sample)
    or (source_type='opening' and source_id in (select id from parties where is_sample));
  delete from journal_entries where deal_id in (select id from deals where is_sample) or payment_id in (select id from payments where is_sample)
    or (source_type='opening' and source_id in (select id from parties where is_sample));
  alter table journal_lines enable trigger journal_lines_guard;
  alter table journal_entries enable trigger journal_entries_guard;
  delete from payments where is_sample;
  alter table deals disable trigger deals_bd;
  alter table deal_trucks disable trigger trucks_post;
  alter table deal_expenses disable trigger expenses_post;
  delete from deals where is_sample;
  alter table deals enable trigger deals_bd;
  alter table deal_trucks enable trigger trucks_post;
  alter table deal_expenses enable trigger expenses_post;
  delete from parties where is_sample;
end $$;
-- ===== REPORTING VIEWS =====
create view public.truck_summary with (security_invoker = true) as
select t.*,
  p.name as transporter_name,
  case when t.buyer_net_kg is null then null else t.supplier_net_kg - t.buyer_net_kg end as shortage_kg,
  case when t.buyer_net_kg is null or t.supplier_net_kg = 0 then null
       else round((t.supplier_net_kg - t.buyer_net_kg) / t.supplier_net_kg * 100, 3) end as shortage_pct,
  coalesce((select sum(a.amount) from payment_allocations a join payments py on py.id = a.payment_id
            where a.truck_id = t.id and py.status = 'posted'), 0) as freight_paid
from public.deal_trucks t left join public.parties p on p.id = t.transporter_id;

create view public.deal_summary with (security_invoker = true) as
with tk as (
  select deal_id,
    count(*) filter (where status <> 'cancelled') as truck_count,
    count(*) filter (where status = 'delivered') as delivered_trucks,
    count(*) filter (where status = 'in_transit') as in_transit_trucks,
    coalesce(sum(supplier_net_kg) filter (where status <> 'cancelled'),0) as loaded_kg,
    coalesce(sum(buyer_net_kg) filter (where status <> 'cancelled'),0) as delivered_kg,
    coalesce(sum(supplier_net_kg - buyer_net_kg) filter (where status <> 'cancelled' and buyer_net_kg is not null),0) as shortage_kg,
    coalesce(sum(supplier_net_kg) filter (where status <> 'cancelled' and buyer_net_kg is not null),0) as loaded_kg_of_delivered,
    coalesce(sum(freight_amount) filter (where status <> 'cancelled'),0) as freight_total
  from public.deal_trucks group by deal_id
), ex as (
  select e.deal_id,
    coalesce(sum(g.taxable) filter (where e.side = 'supplier'),0) as loading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'buyer'),0) as unloading_exp,
    coalesce(sum(g.taxable) filter (where e.side = 'transport'),0) as transport_exp_other,
    coalesce(sum(g.taxable) filter (where e.side = 'other'),0) as other_exp,
    coalesce(sum(g.taxable + g.tax),0) as expense_payable,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'supplier'),0) as supplier_side_exp_total,
    coalesce(sum(g.taxable + g.tax) filter (where e.side = 'buyer'),0) as buyer_side_exp_total
  from public.deal_expenses e cross join lateral public.gst_split(e.amount, e.gst_applicable, e.gst_pct, e.tax_inclusive) g
  group by e.deal_id
), al as (
  select a.deal_id,
    coalesce(sum(a.amount) filter (where p.payment_type = 'supplier_payment'),0) as supplier_paid,
    coalesce(sum(a.amount) filter (where p.payment_type = 'buyer_receipt'),0) as buyer_received,
    coalesce(sum(a.amount) filter (where p.payment_type = 'transporter_payment'),0) as transport_paid,
    coalesce(sum(a.amount) filter (where p.payment_type = 'other_payment'),0) as other_paid
  from public.payment_allocations a join public.payments p on p.id = a.payment_id and p.status = 'posted'
  group by a.deal_id
), base as (
  select d.*,
    c.name as commodity_name, s.name as supplier_name, b.name as buyer_name,
    public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit) * 100 as purchase_rate_qtl,
    public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit) * 1000 as purchase_rate_mt,
    public.rate_per_kg(d.selling_rate, d.selling_rate_unit) * 100 as selling_rate_qtl,
    public.rate_per_kg(d.selling_rate, d.selling_rate_unit) * 1000 as selling_rate_mt,
    coalesce(tk.truck_count,0) as truck_count, coalesce(tk.delivered_trucks,0) as delivered_trucks,
    coalesce(tk.in_transit_trucks,0) as in_transit_trucks,
    coalesce(tk.loaded_kg,0) as loaded_kg, coalesce(tk.delivered_kg,0) as delivered_kg,
    coalesce(tk.shortage_kg,0) as shortage_kg,
    case when coalesce(tk.loaded_kg_of_delivered,0) = 0 then 0 else round(tk.shortage_kg / tk.loaded_kg_of_delivered * 100, 3) end as shortage_pct,
    coalesce(tk.freight_total,0) as freight_total,
    round(coalesce(tk.loaded_kg,0) * public.rate_per_kg(d.purchase_rate, d.purchase_rate_unit), 2) as purchase_gross,
    round(coalesce(tk.delivered_kg,0) * public.rate_per_kg(d.selling_rate, d.selling_rate_unit), 2) as sales_gross,
    coalesce(ex.loading_exp,0) as loading_exp, coalesce(ex.unloading_exp,0) as unloading_exp,
    coalesce(ex.transport_exp_other,0) as transport_exp_other, coalesce(ex.other_exp,0) as other_exp,
    coalesce(ex.expense_payable,0) as expense_payable,
    coalesce(al.supplier_paid,0) as supplier_paid, coalesce(al.buyer_received,0) as buyer_received,
    coalesce(al.transport_paid,0) as transport_paid, coalesce(al.other_paid,0) as other_paid
  from public.deals d
  join public.commodities c on c.id = d.commodity_id
  join public.parties s on s.id = d.supplier_id
  join public.parties b on b.id = d.buyer_id
  left join tk on tk.deal_id = d.id left join ex on ex.deal_id = d.id left join al on al.deal_id = d.id
), calc as (
  select base.*,
    pg.taxable as purchase_amount, pg.tax as purchase_tax, pg.taxable + pg.tax as purchase_total,
    sg.taxable as sales_amount, sg.tax as sales_tax, sg.taxable + sg.tax as sales_total,
    base.freight_total + base.transport_exp_other as transport_exp
  from base
  cross join lateral public.gst_split(base.purchase_gross, base.p_gst_applicable, base.p_gst_pct, base.p_tax_inclusive) pg
  cross join lateral public.gst_split(base.sales_gross, base.s_gst_applicable, base.s_gst_pct, base.s_tax_inclusive) sg
)
select calc.*,
  sales_amount - purchase_amount as gross_margin,
  sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp as net_profit,
  case when delivered_kg > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp) / (delivered_kg/100), 2) end as profit_per_qtl,
  case when sales_amount > 0 then round((sales_amount - purchase_amount - loading_exp - unloading_exp - transport_exp - other_exp) / sales_amount * 100, 2) end as margin_pct,
  -- estimate used before any delivery weights exist
  round(coalesce(expected_qty_kg,0) * (public.rate_per_kg(selling_rate, selling_rate_unit) - public.rate_per_kg(purchase_rate, purchase_rate_unit)), 2)
    - loading_exp - unloading_exp - transport_exp - other_exp as estimated_profit,
  (truck_count > 0 and delivered_trucks = truck_count and status in ('delivered','completed')) as is_final,
  greatest(purchase_total - supplier_paid, 0) as supplier_balance,
  greatest(sales_total - buyer_received, 0) as buyer_balance,
  greatest(freight_total - transport_paid, 0) as transport_balance,
  case
    when status = 'cancelled' then 'unsettled'
    when (supplier_paid + buyer_received + transport_paid + other_paid) = 0 then 'unsettled'
    when supplier_paid >= purchase_total and buyer_received >= sales_total and transport_paid >= freight_total and (purchase_total + sales_total) > 0 then 'settled'
    else 'partially_settled' end as payment_status
from calc;

create view public.party_balances with (security_invoker = true) as
select p.id, p.name, p.city, p.mobile, p.gstin, p.active, p.is_sample,
  coalesce(array(select r.role::text from public.party_roles r where r.party_id = p.id order by r.role), '{}') as roles,
  coalesce(sum(jl.debit - jl.credit) filter (where je.source_type = 'opening'),0) as opening_net,
  coalesce(sum(jl.credit - jl.debit) filter (where je.source_type = 'purchase'),0) as total_purchases,
  coalesce(sum(jl.debit - jl.credit) filter (where je.source_type = 'sale'),0) as total_sales,
  coalesce(sum(jl.credit - jl.debit) filter (where je.source_type = 'freight'),0) as total_freight,
  coalesce(sum(jl.credit - jl.debit) filter (where je.source_type = 'expense'),0) as total_expenses,
  coalesce(sum(jl.debit - jl.credit) filter (where je.source_type = 'payment' and a.code = 'AP'),0) as total_payments,
  coalesce(sum(jl.credit - jl.debit) filter (where je.source_type = 'payment' and a.code = 'AR'),0) as total_receipts,
  coalesce(sum(jl.debit),0) as total_debit, coalesce(sum(jl.credit),0) as total_credit,
  coalesce(sum(jl.debit - jl.credit),0) as balance  -- >0 receivable from party, <0 payable to party
from public.parties p
left join public.journal_lines jl on jl.party_id = p.id
left join public.journal_entries je on je.id = jl.entry_id
left join public.accounts a on a.id = jl.account_id
group by p.id;

create view public.party_ledger with (security_invoker = true) as
select jl.id, jl.party_id, je.entry_date, je.entry_no, je.source_type, je.description, je.deal_id, d.deal_no,
  je.payment_id, py.mode as payment_mode, coalesce(py.bank_ref, py.upi_ref) as reference, je.is_reversal,
  jl.debit, jl.credit, je.created_at
from public.journal_lines jl
join public.journal_entries je on je.id = jl.entry_id
left join public.deals d on d.id = je.deal_id
left join public.payments py on py.id = je.payment_id
where jl.party_id is not null or jl.account_id = public.acct('EXP_PAYABLE');

create view public.deal_ledger with (security_invoker = true) as
select jl.id, je.deal_id, je.entry_date, je.entry_no, je.source_type as txn_type, jl.party_id, pa.name as party_name,
  je.description, jl.debit, jl.credit, null::public.payment_mode as payment_mode, null::text as reference,
  je.is_reversal, je.created_at
from public.journal_lines jl
join public.journal_entries je on je.id = jl.entry_id
join public.accounts a on a.id = jl.account_id
left join public.parties pa on pa.id = jl.party_id
where je.deal_id is not null and a.kind in ('payable','receivable')
union all
select al.id, al.deal_id, p.payment_date, p.payment_no, p.payment_type::text, p.party_id, pa.name,
  coalesce(p.remarks, initcap(replace(p.payment_type::text,'_',' '))) ||
    case when p.status = 'cancelled' then ' (cancelled)' else '' end,
  case when p.payment_type in ('buyer_receipt','other_receipt') then 0 else al.amount end,
  case when p.payment_type in ('buyer_receipt','other_receipt') then al.amount else 0 end,
  p.mode, coalesce(p.bank_ref, p.upi_ref), false, p.created_at
from public.payment_allocations al
join public.payments p on p.id = al.payment_id and p.status = 'posted'
join public.parties pa on pa.id = p.party_id;

create view public.payment_summary with (security_invoker = true) as
select p.*, pa.name as party_name, ac.name as account_name, ac.kind as account_kind,
  coalesce((select sum(amount) from public.payment_allocations a where a.payment_id = p.id),0) as allocated,
  p.amount - coalesce((select sum(amount) from public.payment_allocations a where a.payment_id = p.id),0) as unallocated
from public.payments p join public.parties pa on pa.id = p.party_id join public.accounts ac on ac.id = p.account_id;

create view public.account_balances with (security_invoker = true) as
select a.id, a.name, a.kind, a.code, a.bank_name, a.account_number, a.active,
  coalesce(sum(t.inflow),0) as total_in, coalesce(sum(t.outflow),0) as total_out,
  coalesce(sum(t.inflow - t.outflow),0) as balance
from public.accounts a left join public.account_transactions t on t.account_id = a.id
where a.kind in ('cash','bank','financial') group by a.id;

create view public.expense_report with (security_invoker = true) as
select e.*, c.name as category_name, d.deal_no, d.deal_date, d.commodity_id, pa.name as payee_name, g.taxable, g.tax, g.taxable + g.tax as total
from public.deal_expenses e join public.expense_categories c on c.id = e.category_id join public.deals d on d.id = e.deal_id
left join public.parties pa on pa.id = e.payee_party_id
cross join lateral public.gst_split(e.amount, e.gst_applicable, e.gst_pct, e.tax_inclusive) g;

-- ===== RLS =====
alter table public.user_profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.commodities enable row level security;
alter table public.parties enable row level security;
alter table public.party_roles enable row level security;
alter table public.accounts enable row level security;
alter table public.expense_categories enable row level security;
alter table public.number_counters enable row level security;
alter table public.deals enable row level security;
alter table public.deal_trucks enable row level security;
alter table public.deal_expenses enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.documents enable row level security;
alter table public.audit_log enable row level security;

create policy "profiles read" on public.user_profiles for select to authenticated using ((select public.is_staff()));
create policy "profiles update own" on public.user_profiles for update to authenticated using (id = (select auth.uid()) or (select public.has_role((select auth.uid()),'admin')));
create policy "roles read" on public.user_roles for select to authenticated using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()),'admin')));
create policy "roles admin insert" on public.user_roles for insert to authenticated with check ((select public.has_role((select auth.uid()),'admin')));
create policy "roles admin delete" on public.user_roles for delete to authenticated using ((select public.has_role((select auth.uid()),'admin')) and user_id <> (select auth.uid()));

-- staff read/write masters & deals; admins delete
do $$ declare t text; begin
  foreach t in array array['commodities','parties','party_roles','expense_categories','deals','deal_trucks','deal_expenses','documents'] loop
    execute format('create policy "staff read" on public.%I for select to authenticated using ((select public.is_staff()))', t);
    execute format('create policy "staff insert" on public.%I for insert to authenticated with check ((select public.is_staff()))', t);
    execute format('create policy "staff update" on public.%I for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()))', t);
  end loop;
  foreach t in array array['commodities','parties','expense_categories','deals'] loop
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.has_role((select auth.uid()),''admin'')))', t);
  end loop;
  foreach t in array array['party_roles','deal_trucks','deal_expenses','documents'] loop
    execute format('create policy "staff delete" on public.%I for delete to authenticated using ((select public.is_staff()))', t);
  end loop;
  -- accounting tables: read-only to staff, writes only through posting functions
  foreach t in array array['payments','payment_allocations','journal_entries','journal_lines'] loop
    execute format('create policy "staff read" on public.%I for select to authenticated using ((select public.is_staff()))', t);
  end loop;
end $$;
create policy "staff read" on public.accounts for select to authenticated using ((select public.is_staff()));
create policy "staff insert" on public.accounts for insert to authenticated with check ((select public.is_staff()) and kind in ('cash','bank','financial') and not is_system);
create policy "staff update" on public.accounts for update to authenticated using ((select public.is_staff()) and not is_system) with check ((select public.is_staff()) and not is_system);
create policy "admin read" on public.audit_log for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));

-- function grants
do $$ declare f text; begin
  foreach f in array array['public.acct(text)','public.can_post()','public.reverse_entry(uuid,text)',
    'public.sync_entry(text,uuid,date,uuid,uuid,text,jsonb)','public.sync_deal_postings(uuid)','public.refresh_deal_status(uuid)',
    'public.trg_deal_child_changed()','public.trg_deal_changed()','public.trg_deal_before_delete()','public.trg_party_opening()',
    'public.trg_account_opening()','public.trg_audit()','public.handle_new_user()','public.deals_before_ins()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['public.create_payment(jsonb,jsonb)','public.cancel_payment(uuid,text)','public.allocate_payment(uuid,jsonb)','public.remove_sample_data()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.acct(text) to authenticated;

-- storage policies (bucket "documents" is private)
create policy "staff read docs" on storage.objects for select to authenticated using (bucket_id = 'documents' and (select public.is_staff()));
create policy "staff upload docs" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and (select public.is_staff()));
create policy "staff delete docs" on storage.objects for delete to authenticated using (bucket_id = 'documents' and (select public.is_staff()));
