begin;
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000101','sg-test-a@example.invalid'),
('00000000-0000-4000-8000-000000000102','sg-test-b@example.invalid'),
('00000000-0000-4000-8000-000000000103','sg-test-admin@example.invalid');
insert into public.sg_clients(id,name) values
('00000000-0000-4000-8000-000000000201','Teste A'),
('00000000-0000-4000-8000-000000000202','Teste B');
insert into public.sg_members(user_id,role,client_id) values
('00000000-0000-4000-8000-000000000101','client','00000000-0000-4000-8000-000000000201'),
('00000000-0000-4000-8000-000000000102','client','00000000-0000-4000-8000-000000000202'),
('00000000-0000-4000-8000-000000000103','admin',null);
insert into public.sg_projects(client_id,title) values
('00000000-0000-4000-8000-000000000201','Projeto A'),
('00000000-0000-4000-8000-000000000202','Projeto B');
insert into public.sg_finance(client_id,title,amount,due_date) values
('00000000-0000-4000-8000-000000000201','A',10,current_date),
('00000000-0000-4000-8000-000000000202','B',20,current_date);
insert into public.sg_tasks(title) values ('Tarefa interna');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
do $$ begin
 if (select count(*) from public.sg_clients)<>1 or (select count(*) from public.sg_projects)<>1 or (select count(*) from public.sg_finance)<>1 or (select count(*) from public.sg_members)<>1 or (select count(*) from public.sg_tasks)<>0 then raise exception 'RLS failed for A'; end if;
 if exists(select 1 from public.sg_projects where title='Projeto B') then raise exception 'Cross-client read'; end if;
 update public.sg_projects set progress=100 where title='Projeto A';
 if found then raise exception 'Client update allowed'; end if;
 begin
 insert into public.sg_tickets(client_id,title,message) values('00000000-0000-4000-8000-000000000202','Cross-client','No');
 raise exception 'Cross-client insert allowed';
 exception when insufficient_privilege then null; end;
 insert into public.sg_tickets(client_id,title,message) values('00000000-0000-4000-8000-000000000201','Ticket A','Allowed');
 begin
 update public.sg_members set role='admin' where user_id='00000000-0000-4000-8000-000000000101';
 raise exception 'Role escalation allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
do $$ begin
 if (select count(*) from public.sg_projects)<>1 or exists(select 1 from public.sg_projects where title='Projeto A') or (select count(*) from public.sg_tickets)<>0 then raise exception 'RLS failed for B'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
do $$ begin
 if (select count(*) from public.sg_projects)<>2 or (select count(*) from public.sg_tasks)<>1 then raise exception 'Admin failed'; end if;
 update public.sg_projects set progress=25 where title in ('Projeto A','Projeto B');
 if not found then raise exception 'Admin update failed'; end if;
end $$;
reset role;
rollback;
select 'PASS: isolamento clientes, admin, chamados e bloqueio de escalonamento; dados de teste revertidos' as resultado;
