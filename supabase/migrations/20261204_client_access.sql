begin;
alter table public.sg_members add column must_change_password boolean not null default false;
alter table public.sg_members add column access_after bigint not null default 0;
create unique index sg_one_client_login on public.sg_members(client_id) where role='client';
-- A conta recém-liberada pode ler seu vínculo, mas não os dados do cliente até trocar a senha.
do $$
declare t text;
begin
 foreach t in array array['sg_clients','sg_projects','sg_finance','sg_tickets'] loop
 execute format('create policy password_change_before_read on public.%I as restrictive for select to authenticated using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and (m.role=''admin'' or (m.role=''client'' and not m.must_change_password and coalesce((auth.jwt()->>''iat'')::bigint,0)>=m.access_after))))',t);
 end loop;
end $$;
create policy password_change_before_ticket on public.sg_tickets as restrictive for insert to authenticated with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and (m.role='admin' or (m.role='client' and not m.must_change_password and coalesce((auth.jwt()->>'iat')::bigint,0)>=m.access_after))));
grant select,insert,update on public.sg_members to service_role;
grant select on public.sg_clients to service_role;
commit;
