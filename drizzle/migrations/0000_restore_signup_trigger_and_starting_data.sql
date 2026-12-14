drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

insert into public.commodities(name, hsn_code)
select v.name, v.hsn from (values ('Maize','1005'),('Paddy','1006')) as v(name, hsn)
where not exists (select 1 from public.commodities c where c.name = v.name);

insert into public.accounts(code, name, kind, is_system)
select v.code, v.name, v.kind::public.account_kind, true from (values
 ('CASH','Cash in Hand','cash'),
 ('PURCHASE','Purchase Account','purchase'),
 ('SALES','Sales Revenue','sales'),
 ('FREIGHT','Transportation Expense','freight'),
 ('DIRECT_EXP','Direct Expenses','expense'),
 ('AP','Accounts Payable','payable'),
 ('AR','Accounts Receivable','receivable'),
 ('EXP_PAYABLE','Expenses Payable (no party)','payable'),
 ('GST_IN','GST Input','tax'),
 ('GST_OUT','GST Output','tax'),
 ('OPENING','Opening Balance Equity','equity')) as v(code, name, kind)
where not exists (select 1 from public.accounts a where a.code = v.code);

insert into public.expense_categories(name, is_system)
select v.name, true from (values ('Loading'),('Unloading'),('Labour'),('Hamali'),('Weighbridge'),('Commission'),('Transportation'),('Miscellaneous')) as v(name)
where not exists (select 1 from public.expense_categories e where e.name = v.name);