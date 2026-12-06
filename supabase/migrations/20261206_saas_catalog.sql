-- Catálogo comercial interno. Não contém pessoas, contas, campanhas nem assinaturas.
begin;
create table public.sg_saas_plan_drafts (
 id uuid primary key default gen_random_uuid(),
 product text not null default 'connect' check(product = 'connect'),
 name text not null check(length(btrim(name)) between 1 and 80),
 monthly_price numeric(8,2) not null check(monthly_price >= 0 and monthly_price <= 999999.99),
 description text not null default '' check(length(description) <= 1200),
 archived boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.sg_saas_plan_drafts enable row level security;
revoke all on public.sg_saas_plan_drafts from public, anon, authenticated;
grant select on public.sg_saas_plan_drafts to authenticated;
grant insert (product,name,monthly_price,description,archived) on public.sg_saas_plan_drafts to authenticated;
grant update (name,monthly_price,description,archived) on public.sg_saas_plan_drafts to authenticated;
create policy saas_admin_read on public.sg_saas_plan_drafts for select to authenticated
 using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role='admin'));
create policy saas_admin_insert on public.sg_saas_plan_drafts for insert to authenticated
 with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role='admin'));
create policy saas_admin_update on public.sg_saas_plan_drafts for update to authenticated
 using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role='admin'))
 with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role='admin'));
commit;
