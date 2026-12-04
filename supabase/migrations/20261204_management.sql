-- SoftGestão: módulos privados. Não modifica contas existentes.
begin;
create table public.sg_proposals (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 160), title text not null check(length(title) between 1 and 160),
 scope text not null, exclusions text, amount numeric(12,2) not null check(amount>=0), payment_terms text, due_date date, status text not null default 'Rascunho' check(status in ('Rascunho','Enviada','Aceita','Recusada','Expirada')), created_at timestamptz not null default now()
);
create table public.sg_contracts (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.sg_clients(id), title text not null check(length(title) between 1 and 160), start_date date not null,
 due_date date, amount numeric(12,2) not null check(amount>=0), status text not null default 'Em preparação' check(status in ('Em preparação','Aguardando assinatura','Vigente','Encerrado','Cancelado')), notes text, created_at timestamptz not null default now(),check(due_date is null or due_date>=start_date)
);
create table public.sg_expenses (
 id uuid primary key default gen_random_uuid(),title text not null check(length(title) between 1 and 160),category text not null,amount numeric(12,2) not null check(amount>=0),due_date date not null,status text not null default 'A pagar' check(status in ('A pagar','Pago','Cancelado')),created_at timestamptz not null default now()
);
create table public.sg_recurring (
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.sg_clients(id),title text not null check(length(title) between 1 and 160),amount numeric(12,2) not null check(amount>=0),
 due_date date not null,billing_day int not null check(billing_day between 1 and 31),active boolean not null default true,created_at timestamptz not null default now()
);
alter table public.sg_finance add column recurring_id uuid references public.sg_recurring(id);
create unique index sg_recurring_charge_period on public.sg_finance(recurring_id,due_date) where recurring_id is not null;
alter table public.sg_tasks add column due_time time;
alter table public.sg_tasks add column category text not null default 'Tarefa' check(category in ('Tarefa','Reunião','Entrega','Retorno'));
do $$
declare t text;
begin
 foreach t in array array['sg_proposals','sg_contracts','sg_expenses','sg_recurring'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant select,insert,update on public.%I to authenticated',t);
  execute format('create policy admin_read on public.%I for select to authenticated using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
  execute format('create policy admin_insert on public.%I for insert to authenticated with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
  execute format('create policy admin_update on public.%I for update to authenticated using (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin'')) with check (exists(select 1 from public.sg_members m where m.user_id=(select auth.uid()) and m.role=''admin''))',t);
 end loop;
end $$;
create index sg_contracts_client_idx on public.sg_contracts(client_id);
create index sg_recurring_client_idx on public.sg_recurring(client_id);
-- A geração é explícita, transacional, idempotente para cada vencimento; não processa pagamentos.
create function public.sg_generate_monthly_charge(p_recurring_id uuid,p_due date) returns uuid language plpgsql security invoker set search_path='' as $$
declare r public.sg_recurring%rowtype; charge uuid; month_start date; next_day date;
begin
 if not exists(select 1 from public.sg_members where user_id=(select auth.uid()) and role='admin') then raise exception 'Acesso não autorizado'; end if;
 select * into r from public.sg_recurring where id=p_recurring_id for update;
 if not found or not r.active then raise exception 'Mensalidade inativa ou inexistente'; end if;
 if r.due_date<>p_due then raise exception 'Vencimento mudou; atualize os dados'; end if;
 if not exists(select 1 from public.sg_clients where id=r.client_id and active) then raise exception 'Cliente inativo'; end if;
 if r.due_date > ((now() at time zone 'America/Sao_Paulo')::date + 31) then raise exception 'O vencimento ainda está distante'; end if;
 insert into public.sg_finance(client_id,title,amount,due_date,status,recurring_id) values(r.client_id,r.title,r.amount,r.due_date,'A receber',r.id)
 on conflict(recurring_id,due_date) where recurring_id is not null do nothing returning id into charge;
 if charge is null then select id into charge from public.sg_finance where recurring_id=r.id and due_date=r.due_date; end if;
 month_start=(date_trunc('month',r.due_date)+interval '1 month')::date;
 next_day=month_start + (least(r.billing_day,extract(day from (month_start+interval '1 month - 1 day'))::int)-1);
 update public.sg_recurring set due_date=next_day where id=r.id;
 return charge;
end $$;
revoke all on function public.sg_generate_monthly_charge(uuid,date) from public,anon;
grant execute on function public.sg_generate_monthly_charge(uuid,date) to authenticated;
-- Bucket privado, limitada a 6 MB por arquivo, sem URLs públicas nem acesso cruzado.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('sg-private-documents','sg-private-documents',false,6291456,array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
create policy sg_documents_read on storage.objects for select to authenticated using (
 bucket_id='sg-private-documents' and (
 exists(select 1 from public.sg_members where user_id=(select auth.uid()) and role='admin')
 or exists(select 1 from public.sg_clients c where c.id::text=(storage.foldername(name))[1] and c.active)
 ));
create policy sg_documents_insert on storage.objects for insert to authenticated with check (
 bucket_id='sg-private-documents' and array_length(storage.foldername(name),1)=1 and
 exists(select 1 from public.sg_clients c where c.id::text=(storage.foldername(name))[1] and c.active)
);
commit;
