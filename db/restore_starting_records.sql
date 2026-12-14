insert into public.commodities(name, hsn_code) values
  ('Maize','1005'), ('Paddy','1006')
on conflict (name) do nothing;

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
  ('OPENING','Opening Balance Equity','equity',true),
  ('ADJ','Other Adjustments','expense',true)
on conflict (code) do nothing;

insert into public.expense_categories(name,is_system) values
  ('Loading',true), ('Unloading',true), ('Labour',true), ('Hamali',true),
  ('Weighbridge',true), ('Commission',true), ('Transportation',true), ('Miscellaneous',true)
on conflict (name) do nothing;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'on_auth_user_created') then
    execute 'create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()';
  end if;
end $$;
insert into public.accounts(code,name,kind,is_system) values ('SETTLE','Direct Settlement Clearing','equity',true)
on conflict (code) do nothing;
