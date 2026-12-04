-- Teste transacional: registros sintéticos revertidos ao final.
begin;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000391','sg-management-admin@example.invalid'),('00000000-0000-4000-8000-000000000392','sg-management-client@example.invalid');
insert into public.sg_clients(id,name) values ('00000000-0000-4000-8000-000000000393','Teste temporário');
insert into public.sg_members(user_id,role,client_id) values ('00000000-0000-4000-8000-000000000391','admin',null),('00000000-0000-4000-8000-000000000392','client','00000000-0000-4000-8000-000000000393');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000391',true);
insert into public.sg_proposals(id,name,title,scope,amount) values('00000000-0000-4000-8000-000000000394','Teste','Teste','Teste',1);
insert into public.sg_recurring(id,client_id,title,amount,due_date,billing_day) values ('00000000-0000-4000-8000-000000000395','00000000-0000-4000-8000-000000000393','Teste',50,current_date,extract(day from current_date)::int);
select public.sg_generate_monthly_charge('00000000-0000-4000-8000-000000000395',current_date);
do $$ begin
 if (select count(*) from public.sg_finance where recurring_id='00000000-0000-4000-8000-000000000395')<>1 then raise exception 'Cobrança não gerada'; end if;
 begin
 perform public.sg_generate_monthly_charge('00000000-0000-4000-8000-000000000395',current_date);
 raise exception 'Duplicidade aceita'; exception when raise_exception then
 if sqlerrm='Duplicidade aceita' then raise; end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000392',true);
do $$ begin
 if exists(select 1 from public.sg_proposals) or exists(select 1 from public.sg_recurring) or exists(select 1 from public.sg_expenses) or exists(select 1 from public.sg_contracts) then raise exception 'Dados internos expostos'; end if;
 if (select count(*) from public.sg_finance where recurring_id='00000000-0000-4000-8000-000000000395')<>1 then raise exception 'Cliente não vê a própria cobrança'; end if;
 begin
 perform public.sg_generate_monthly_charge('00000000-0000-4000-8000-000000000395',current_date);
 raise exception 'Cliente gerou cobrança'; exception when raise_exception then
 if sqlerrm='Cliente gerou cobrança' then raise; end if;
 end;
end $$;
reset role;
rollback;
select 'PASS: módulos internos e geração recorrente isolados' as resultado;
