const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const src=stripTypeScriptTypes(fs.readFileSync('supabase/functions/admin-alerts/index.ts','utf8').replace(/^import .*\n/,''),{mode:'transform'});
const uid='00000000-0000-4000-8000-000000000001', aid='00000000-0000-4000-8000-000000000002', did='00000000-0000-4000-8000-000000000003', lid='00000000-0000-4000-8000-000000000004';
const secret='synthetic-test-only-32-character-event-secret';
const pub=Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)]).toString('base64url'),priv=Buffer.alloc(32,2).toString('base64url'),auth=Buffer.alloc(16,3).toString('base64url');
const endpoint='https://fcm.googleapis.com/fcm/send/synthetic';
const row={id:did,device_id:did,user_id:uid,endpoint,p256dh:pub,auth_key:auth,active:true,alert_id:aid,kind:'purchase',attempts:1,lease:lid};
function setup(options={}){
 let handler;const calls=[],pushes=[],events=new Map(),queued=[];
 vm.runInNewContext(src,{Deno:{env:{get:k=>({SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key',SG_ALERT_EVENT_SECRET:secret,SG_VAPID_SUBJECT:'mailto:test@example.invalid',SG_VAPID_PUBLIC_KEY:options.unconfigured?'':pub,SG_VAPID_PRIVATE_KEY:priv})[k]},serve:h=>handler=h},webpush:{sendNotification:async(s,p,o)=>{pushes.push({s,p:JSON.parse(p),o});if(options.pushCode)throw {statusCode:options.pushCode};}},URL,Request,Response,crypto,TextEncoder,Uint8Array,atob,Date,fetch:async(raw,opts)=>{
  const url=new URL(raw),path=url.pathname,b=opts.body?JSON.parse(opts.body):null;
  calls.push({path,method:opts.method,b,query:url.searchParams});
  if(path==='/auth/v1/user')return Response.json({id:uid});
  if(path.endsWith('sg_members'))return Response.json([{role:options.role||'admin'}]);
  if(path.endsWith('sg_admin_list_alerts'))return Response.json([{id:aid,kind:'purchase',read:false,title:'Compra'}]);
  if(path.endsWith('sg_admin_register_push'))return Response.json(options.conflict?false:true);
  if(path.endsWith('sg_admin_enqueue_alert')){
   const key=b.p_source+':'+b.p_event_key;if(!events.has(key)){events.set(key,aid);queued.push(row);}return Response.json(events.get(key));
  }
  if(path.endsWith('sg_admin_claim_push'))return Response.json(queued.splice(0).concat(options.claim||[]));
  if(path.endsWith('sg_admin_push_devices'))return Response.json(opts.method==='PATCH'?(options.throttle?[]:[row]):options.noDevice?[]:[{...row,active:!options.inactive}]);
  return new Response(null,{status:204});
 }});
 const invoke=(body,headers={Authorization:'Bearer synthetic-admin-jwt-valid',Origin:'https://www.softgestao.com.br'})=>handler(new Request('https://test.invalid',{method:'POST',headers,body:JSON.stringify(body)}));
 return {invoke,calls,pushes,events};
}
test('sem sessão, cliente e origem externa não acessam alertas',async()=>{
 const x=setup();assert.equal((await x.invoke({action:'status'},{})).status,401);assert.equal(x.calls.length,0);
 assert.equal((await x.invoke({action:'status'},{Origin:'https://malicious.invalid'})).status,403);
 const client=setup({role:'client'});assert.equal((await client.invoke({action:'status'})).status,403);
 assert.ok(!client.calls.some(c=>c.path.endsWith('sg_admin_list_alerts')));
});
test('status somente informa chave pública e histórico sem dados de dispositivos',async()=>{
 const x=setup();const r=await x.invoke({action:'status',endpoint});assert.equal(r.status,200);
 const b=await r.json();assert.equal(b.configured,true);assert.equal(b.device_registered,true);assert.equal(b.public_key,pub);assert.ok(!JSON.stringify(b).includes(priv));assert.ok(!JSON.stringify(b).includes(auth));assert.equal(b.alerts.length,1);
});
test('inscrição valida provedor e chaves; não transfere um aparelho de outro administrador',async()=>{
 const s={endpoint,keys:{p256dh:pub,auth}};const x=setup();
 for(const malicious of ['https://127.0.0.1/test','https://fcm.googleapis.com.evil.invalid/send/x','https://fcm.googleapis.com@evil.invalid/send/x','http://fcm.googleapis.com/send/x','https://fcm.googleapis.com:8443/send/x']){
  assert.equal((await x.invoke({action:'subscribe',subscription:{...s,endpoint:malicious}})).status,400);
 }
 assert.equal((await x.invoke({action:'subscribe',subscription:{...s,keys:{p256dh:'invalid',auth}}})).status,400);
 assert.equal((await x.invoke({action:'subscribe',subscription:s})).status,200);
 assert.equal((await setup({conflict:true}).invoke({action:'subscribe',subscription:s})).status,409);
});
const evt={action:'ingest',source:'connect',event_key:'verified-payment-123',kind:'purchase',title:'Compra confirmada',detail:'Registro de pagamento validado'};
const server={'X-SG-Event-Secret':secret};
test('ingestão só por servidor autorizado, deduplicada e sem detalhes pessoais no push',async()=>{
 const x=setup();assert.equal((await x.invoke(evt)).status,403);
 assert.equal((await x.invoke(evt,{'X-SG-Event-Secret':'wrong'})).status,403);
 assert.equal((await x.invoke(evt,{...server,Origin:'https://www.softgestao.com.br'})).status,403);
 assert.equal(x.events.size,0);
 assert.equal((await x.invoke(evt,server)).status,202);
 assert.equal((await x.invoke(evt,server)).status,202);
 assert.equal(x.events.size,1);assert.equal(x.pushes.length,1);
 assert.deepEqual(x.pushes[0].p,{kind:'purchase',id:aid});assert.ok(!JSON.stringify(x.pushes[0].p).includes(evt.detail));
});
test('sem configuração aceita e registra evento, não finge envio',async()=>{
 const x=setup({unconfigured:true});const r=await x.invoke(evt,server);assert.equal(r.status,202);
 assert.equal((await r.json()).delivery.configured,false);assert.equal(x.events.size,1);assert.equal(x.pushes.length,0);
});
test('falha temporária volta à fila e lease é conferido',async()=>{
 const x=setup({pushCode:503,claim:[row]});const r=await x.invoke({action:'drain'},server);
 assert.equal((await r.json()).retry,1);
 const update=x.calls.find(c=>c.path.endsWith('sg_admin_push_queue'));
 assert.equal(update.b.status,'pending');assert.equal(update.query.get('lease'),'eq.'+lid);
});
test('endpoint expirado desativa o dispositivo e falha a entrega',async()=>{
 const x=setup({pushCode:410,claim:[row]});await x.invoke({action:'drain'},server);
 assert.ok(x.calls.some(c=>c.path.endsWith('sg_admin_push_devices')&&c.b?.active===false));
 assert.ok(x.calls.some(c=>c.path.endsWith('sg_admin_push_queue')&&c.b?.status==='failed'));
});
test('revogação de dispositivo impede envio',async()=>{
 const x=setup({inactive:true,claim:[row]});await x.invoke({action:'drain'},server);
 assert.equal(x.pushes.length,0);assert.ok(x.calls.some(c=>c.path.endsWith('sg_admin_push_queue')&&c.b?.status==='cancelled'));
});
test('teste somente no aparelho ativo do administrador e com limite',async()=>{
 const x=setup();assert.equal((await x.invoke({action:'test',endpoint})).status,200);
 assert.equal(x.pushes[0].p.kind,'test');assert.equal((await setup({noDevice:true}).invoke({action:'test',endpoint})).status,409);
 assert.equal((await setup({throttle:true}).invoke({action:'test',endpoint})).status,429);
});
test('manifesto só instala admin, service worker não lê cache ou navega para destino do payload',async()=>{
 const manifest=JSON.parse(fs.readFileSync('admin/manifest.webmanifest','utf8'));
 assert.equal(manifest.scope,'/admin/');assert.equal(manifest.start_url,'/admin/');assert.equal(manifest.display,'standalone');
 assert.deepEqual(manifest.icons.map(x=>[x.sizes,x.purpose]),[['192x192','any'],['512x512','any'],['512x512','maskable']]);
 const html=fs.readFileSync('admin/index.html','utf8');assert.match(html,/rel="apple-touch-icon" href="\/admin\/icon-gold-180.png"/);
 const apple=fs.readFileSync('admin/icon-gold-180.png');assert.equal(apple.readUInt32BE(16),180);assert.equal(apple.readUInt32BE(20),180);
 for(const icon of manifest.icons){const buf=fs.readFileSync(icon.src.slice(1));const [w,h]=icon.sizes.split('x').map(Number);assert.equal(buf.readUInt32BE(16),w);assert.equal(buf.readUInt32BE(20),h);}
 const sw=fs.readFileSync('admin/sw.js','utf8');assert.doesNotMatch(sw,/caches\.|addEventListener\('fetch'/);
 const listeners={},shown=[],opened=[];const self={addEventListener:(key,h)=>listeners[key]=h,location:{origin:'https://www.softgestao.com.br'},registration:{showNotification:(title,opts)=>{shown.push({title,opts});return Promise.resolve();}},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(sw,{self,URL});let pending;
 listeners.push({data:{json:()=>({kind:'purchase',id:aid,title:'SEGREDO',path:'https://malicious.invalid'})},waitUntil:p=>pending=p});await pending;
 assert.equal(shown[0].title,'SoftGestão · Nova compra confirmada');assert.equal(shown[0].opts.icon,'/admin/icon-gold-192.png');assert.ok(!JSON.stringify(shown).includes('SEGREDO'));
 listeners.notificationclick({notification:{close(){},data:{path:'https://malicious.invalid'}},waitUntil:p=>pending=p});await pending;
 assert.deepEqual(opened,['https://www.softgestao.com.br/admin/#alertas']);
});
test('migração restringe tabelas e funções, deduplica e usa lease',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261206_admin_alerts.sql','utf8');
 assert.match(sql,/enable row level security/);assert.match(sql,/revoke all on public.%I from public, anon, authenticated/);
 assert.match(sql,/unique\(source,event_key\)/);assert.match(sql,/unique\(alert_id,device_id\)/);assert.match(sql,/for update of q skip locked/);assert.match(sql,/where sg_admin_push_devices.user_id=p_user/);
 assert.match(sql,/from public,anon,authenticated/);assert.match(sql,/to service_role/);
});
