-- Registro central de eventos e fila de entrega. Não armazena dados de clientes ou pagamentos.
begin;
create table public.sg_admin_alerts (
 id uuid primary key default gen_random_uuid(),
 source text not null check(source ~ '^[a-z0-9_-]{1,40}$'),
 event_key text not null check(length(event_key) between 1 and 160),
 kind text not null check(kind in ('purchase','incident')),
 title text not null check(length(title) between 1 and 120),
 detail text not null check(length(detail) between 1 and 500),
 created_at timestamptz not null default now(),
 unique(source,event_key)
);
create table public.sg_admin_push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.sg_members(user_id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 1 and 2048),
 p256dh text not null check(length(p256dh) between 80 and 100),
 auth_key text not null check(length(auth_key) between 20 and 30),
 active boolean not null default true,
 last_test_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.sg_admin_alert_reads (
 alert_id uuid not null references public.sg_admin_alerts(id) on delete cascade,
 user_id uuid not null references public.sg_members(user_id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(alert_id,user_id)
);
create table public.sg_admin_push_queue (
 id uuid primary key default gen_random_uuid(),
 alert_id uuid not null references public.sg_admin_alerts(id) on delete cascade,
 device_id uuid not null references public.sg_admin_push_devices(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
 attempts int not null default 0 check(attempts between 0 and 5),
 next_attempt_at timestamptz not null default now(),
 lease uuid,
 lease_until timestamptz,
 last_code text,
 unique(alert_id,device_id)
);
create index sg_alert_created on public.sg_admin_alerts(created_at desc);
create index sg_push_due on public.sg_admin_push_queue(next_attempt_at) where status in ('pending','processing');
create index sg_push_devices_user on public.sg_admin_push_devices(user_id);
create index sg_alert_reads_user on public.sg_admin_alert_reads(user_id);
do $$ declare t text; begin
 foreach t in array array['sg_admin_alerts','sg_admin_push_devices','sg_admin_alert_reads','sg_admin_push_queue'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select, insert, update, delete on public.%I to service_role',t);
 end loop;
end $$;
-- A chamada é exclusivamente servidor-servidor. Enfileiramento e deduplicação na mesma transação.
create function public.sg_admin_enqueue_alert(p_source text,p_event_key text,p_kind text,p_title text,p_detail text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 insert into public.sg_admin_alerts(source,event_key,kind,title,detail)
 values(p_source,p_event_key,p_kind,p_title,p_detail)
 on conflict(source,event_key) do nothing returning id into v_id;
 if v_id is not null then
  insert into public.sg_admin_push_queue(alert_id,device_id)
  select v_id,d.id from public.sg_admin_push_devices d join public.sg_members m on m.user_id=d.user_id
  where d.active and m.role='admin';
 else
  select id into v_id from public.sg_admin_alerts where source=p_source and event_key=p_event_key;
 end if;
 return v_id;
end $$;
create function public.sg_admin_register_push(p_user uuid,p_endpoint text,p_p256dh text,p_auth text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.sg_members where user_id=p_user and role='admin') then return false; end if;
 insert into public.sg_admin_push_devices(user_id,endpoint,p256dh,auth_key)
 values(p_user,p_endpoint,p_p256dh,p_auth)
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,active=true
 where sg_admin_push_devices.user_id=p_user returning id into v_id;
 return v_id is not null;
end $$;
create function public.sg_admin_list_alerts(p_user uuid)
returns table(id uuid,source text,kind text,title text,detail text,created_at timestamptz,read boolean)
language sql stable security invoker set search_path='' as $$
 select a.id,a.source,a.kind,a.title,a.detail,a.created_at,r.alert_id is not null
 from public.sg_admin_alerts a left join public.sg_admin_alert_reads r on a.id=r.alert_id and r.user_id=p_user
 where exists(select 1 from public.sg_members m where m.user_id=p_user and m.role='admin')
 order by a.created_at desc,a.id desc limit 100;
$$;
-- Uma entrega pode ser recuperada após expiração do lease. Nunca enviar para conta revogada.
create function public.sg_admin_claim_push()
returns table(id uuid,lease uuid,attempts int,device_id uuid,user_id uuid,endpoint text,p256dh text,auth_key text,alert_id uuid,kind text)
language plpgsql security invoker set search_path='' as $$
begin
 update public.sg_admin_push_queue q set status='cancelled',lease=null,lease_until=null
 where q.status in ('pending','processing') and not exists(
  select 1 from public.sg_admin_push_devices d join public.sg_members m on m.user_id=d.user_id
  where d.id=q.device_id and d.active and m.role='admin');
 update public.sg_admin_push_queue q set status='failed',lease=null,lease_until=null,last_code='max_attempts'
 where q.attempts>=5 and q.status in ('pending','processing') and (q.lease_until is null or q.lease_until<now());
 return query
 with picked as (
  select q.id from public.sg_admin_push_queue q
  join public.sg_admin_push_devices d on d.id=q.device_id
  join public.sg_members m on m.user_id=d.user_id
  where d.active and m.role='admin' and q.attempts<5 and q.next_attempt_at<=now()
    and (q.status='pending' or (q.status='processing' and q.lease_until<now()))
  order by q.next_attempt_at,q.id limit 8 for update of q skip locked
 ), changed as (
  update public.sg_admin_push_queue q set status='processing',attempts=q.attempts+1,
   lease=gen_random_uuid(),lease_until=now()+interval '2 minutes'
  from picked where q.id=picked.id returning q.*
 )
 select q.id,q.lease,q.attempts,d.id,d.user_id,d.endpoint,d.p256dh,d.auth_key,a.id,a.kind
 from changed q join public.sg_admin_push_devices d on q.device_id=d.id join public.sg_admin_alerts a on q.alert_id=a.id;
end $$;
revoke all on function public.sg_admin_enqueue_alert(text,text,text,text,text), public.sg_admin_register_push(uuid,text,text,text), public.sg_admin_list_alerts(uuid), public.sg_admin_claim_push() from public,anon,authenticated;
grant execute on function public.sg_admin_enqueue_alert(text,text,text,text,text), public.sg_admin_register_push(uuid,text,text,text), public.sg_admin_list_alerts(uuid), public.sg_admin_claim_push() to service_role;
commit;
