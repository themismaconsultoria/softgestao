-- Aplicar SOMENTE no projeto dedicado à SoftGestão, após revisão.
begin;
create table public.sg_clients (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 160),
 email text, phone text, active boolean not null default true, created_at timestamptz not null default now()
);
create table public.sg_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('admin','client')),
 client_id uuid references public.sg_clients(id),
 check((role='admin' and client_id is null) or (role='client' and client_id is not null))
);
create table public.sg_projects (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.sg_clients(id),
 title text not null check(length(title) between 1 and 160), status text not null default 'Planejado' check(status in ('Planejado','Em andamento','Aguardando cliente','Concluído')),
 progress int not null default 0 check(progress between 0 and 100), next_step text, due_date date, updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table public.sg_finance (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.sg_clients(id),
 title text not null check(length(title) between 1 and 160), amount numeric(12,2) not null check(amount>=0),
 due_date date not null, status text not null default 'A receber' check(status in ('A receber','Pago','Cancelado')),
 created_at timestamptz not null default now()
);
create table public.sg_tickets (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.sg_clients(id),
 title text not null check(length(title) between 1 and 160), message text not null check(length(message) between 1 and 3000),
 status text not null default 'Aberto' check(status in ('Aberto','Em atendimento','Resolvido')), response text,
 created_at timestamptz not null default now()
);
create table public.sg_tasks (
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 160),
 due_date date, priority text not null default 'Normal' check(priority in ('Alta','Normal')), status text not null default 'Pendente' check(status in ('Pendente','Concluída')),
 created_at timestamptz not null default now()
);
create table public.sg_leads (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 160), contact text,
 service text, next_step text, due_date date, status text not null default 'Novo' check(status in ('Novo','Em negociação','Proposta enviada','Ganho','Perdido')),
 created_at timestamptz not null default now()
);
alter table public.sg_members enable row level security;
revoke all on public.sg_members from anon, authenticated;
grant select on public.sg_members to authenticated;
create policy members_read_self on public.sg_members for select to authenticated using (user_id=(select auth.uid()));
-- Sem função security definer: a política de membros permite ler somente o próprio vínculo.
do $$
declare t text;
begin
 foreach t in array array['sg_clients','sg_projects','sg_finance','sg_tickets','sg_tasks','sg_leads'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant select, insert, update on public.%I to authenticated',t);
 execute format('create policy admin_read on public.%I for select to authenticated using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
 execute format('create policy admin_insert on public.%I for insert to authenticated with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
 execute format('create policy admin_update on public.%I for update to authenticated using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin'')) with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
 end loop;
end $$;
create policy client_read_self on public.sg_clients for select to authenticated using (active and exists(select 1 from public.sg_members m where m.role='client' and m.client_id=sg_clients.id));
do $$
declare t text;
begin
 foreach t in array array['sg_projects','sg_finance','sg_tickets'] loop
 execute format('create policy client_read_own on public.%I for select to authenticated using (exists(select 1 from public.sg_clients c where c.id=%I.client_id and c.active) and exists(select 1 from public.sg_members m where m.role=''client'' and m.client_id=%I.client_id))',t,t,t);
 end loop;
end $$;
create policy client_open_ticket on public.sg_tickets for insert to authenticated with check (
 status='Aberto' and response is null and exists(select 1 from public.sg_clients c where c.id=sg_tickets.client_id and c.active)
 and exists(select 1 from public.sg_members m where m.role='client' and m.client_id=sg_tickets.client_id)
);
create index sg_members_client_idx on public.sg_members(client_id);
create index sg_projects_client_idx on public.sg_projects(client_id);
create index sg_finance_client_idx on public.sg_finance(client_id);
create index sg_tickets_client_idx on public.sg_tickets(client_id);
commit;
