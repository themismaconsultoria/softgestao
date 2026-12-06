-- Executar no ambiente de teste após a migration; todos os registros são revertidos.
begin;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000491','sg-saas-admin@example.invalid'),('00000000-0000-4000-8000-000000000492','sg-saas-client@example.invalid');
insert into public.sg_clients(id,name) values ('00000000-0000-4000-8000-000000000493','Teste temporário SaaS');
insert into public.sg_members(user_id,role,client_id) values ('00000000-0000-4000-8000-000000000491','admin',null),('00000000-0000-4000-8000-000000000492','client','00000000-0000-4000-8000-000000000493');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000491',true);
insert into public.sg_saas_plan_drafts(product,name,monthly_price) values ('connect','Teste SaaS temporário 491',49.90);
update public.sg_saas_plan_drafts set archived=true where name='Teste SaaS temporário 491';
do $$ begin
 if not exists(select 1 from public.sg_saas_plan_drafts where name='Teste SaaS temporário 491' and archived) then raise exception 'Admin não pode editar rascunhos'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000492',true);
do $$ begin
 if exists(select 1 from public.sg_saas_plan_drafts) then raise exception 'Catálogo interno exposto'; end if;
 begin
 insert into public.sg_saas_plan_drafts(name,monthly_price) values('Bloqueado',1);
 raise exception 'Cliente conseguiu criar rascunho'; exception when insufficient_privilege then null;
 end;
 update public.sg_saas_plan_drafts set archived=false where name='Teste SaaS temporário 491';
 if found then raise exception 'Cliente conseguiu editar rascunho'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin
 perform 1 from public.sg_saas_plan_drafts;
 raise exception 'Anônimo conseguiu ler rascunhos'; exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
select 'PASS: catálogo SaaS isolado' as resultado;
