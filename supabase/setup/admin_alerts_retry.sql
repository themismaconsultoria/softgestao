-- Instalação explícita APÓS validar a Edge Function. Não inserir segredos neste arquivo.
-- Requisitos: extensões pg_cron, pg_net e Vault habilitadas no projeto correto.
-- Criar no Vault sg_alert_function_url (URL HTTPS da função admin-alerts)
-- e sg_alert_event_secret (mesmo segredo SG_ALERT_EVENT_SECRET da função).
do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='sg_alert_function_url') or
    not exists(select 1 from vault.decrypted_secrets where name='sg_alert_event_secret') then
  raise exception 'Configure os dois valores no Vault antes de ativar a fila';
 end if;
end $$;
-- A verificação ocorre a cada minuto, mas o HTTP só acontece com itens pendentes ou lease vencido.
select cron.schedule('sg-admin-push-retries','* * * * *',$task$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='sg_alert_function_url' limit 1),
  headers := jsonb_build_object('Content-Type','application/json','X-SG-Event-Secret',
     (select decrypted_secret from vault.decrypted_secrets where name='sg_alert_event_secret' limit 1)),
  body := '{"action":"drain"}'::jsonb,
  timeout_milliseconds := 30000
 )
 where exists (select 1 from public.sg_admin_push_queue
  where (status='pending' and next_attempt_at<=now()) or
   (status='processing' and lease_until<now()));
$task$);
