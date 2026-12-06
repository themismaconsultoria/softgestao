-- Homologação transacional pós-migration: dados sintéticos, nenhum push real.
begin;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000000701','sg-alert-admin@example.invalid'),('00000000-0000-4000-8000-000000000702','sg-alert-client@example.invalid');
insert into public.sg_clients(id,name) values ('00000000-0000-4000-8000-000000000703','Teste alertas');
insert into public.sg_members(user_id,role,client_id) values ('00000000-0000-4000-8000-000000000701','admin',null),('00000000-0000-4000-8000-000000000702','client','00000000-0000-4000-8000-000000000703');
set local role service_role;
do $$ declare a uuid; b uuid; begin
 if not public.sg_admin_register_push('00000000-0000-4000-8000-000000000701','https://fcm.googleapis.com/fcm/send/sg-alert-test-701',repeat('A',87),repeat('B',22)) then raise exception 'Falha registro admin'; end if;
 if public.sg_admin_register_push('00000000-0000-4000-8000-000000000702','https://fcm.googleapis.com/fcm/send/sg-alert-test-702',repeat('A',87),repeat('B',22)) then raise exception 'Cliente inscreveu aparelho'; end if;
 a:=public.sg_admin_enqueue_alert('test','sg-alert-test-701','purchase','Teste','Evento sintético');
 b:=public.sg_admin_enqueue_alert('test','sg-alert-test-701','purchase','Teste','Evento sintético');
 if a<>b then raise exception 'Duplicação de evento'; end if;
 if (select count(*) from public.sg_admin_push_queue q join public.sg_admin_push_devices d on d.id=q.device_id where q.alert_id=a and d.user_id='00000000-0000-4000-8000-000000000701')<>1 then raise exception 'Duplicação de entrega'; end if;
 if not exists(select 1 from public.sg_admin_list_alerts('00000000-0000-4000-8000-000000000701') x where x.id=a) then raise exception 'Admin não vê alerta'; end if;
 if exists(select 1 from public.sg_admin_list_alerts('00000000-0000-4000-8000-000000000702')) then raise exception 'Cliente lê histórico'; end if;
 -- Não invocar claim global em produção: poderia pegar itens reais, mesmo com rollback.
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000702',true);
do $$ begin
 begin perform 1 from public.sg_admin_push_devices; raise exception 'Chaves expostas'; exception when insufficient_privilege then null; end;
 begin perform public.sg_admin_enqueue_alert('test','bad','incident','Teste','Teste'); raise exception 'RPC exposta'; exception when insufficient_privilege then null; end;
 begin perform 1 from public.sg_admin_alerts; raise exception 'Alertas expostos'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS: isolamento dos alertas e deduplicação' as resultado;
