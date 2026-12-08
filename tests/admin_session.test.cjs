const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('portal/app.js','utf8'),key='sg-admin-refresh:https://sample.supabase.co';
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.textContent='';this.value='';this.attrs={};this.handlers={};this.dataset={};this.className='';this.isConnected=true;this.classList={add:c=>this.className+=' '+c};}
 append(...c){this.children.push(...c)}replaceChildren(...c){this.children=c}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}addEventListener(e,h){this.handlers[e]=h}focus(){}close(){this.open=false}querySelector(tag){return all(this,n=>n.tagName===tag.toUpperCase())[0]}
}
const all=(n,fn)=>[...(fn(n)?[n]:[]),...n.children.flatMap(c=>all(c,fn))];
const tick=()=>new Promise(r=>setImmediate(r));
function setup(store=new Map(),opts={}){
 const app=new Element('div'),body=new Element('body'),requests=[],timers=[],events={};body.dataset={area:opts.area||'admin'};
 let number=0,clock=1000000000,offline=!!opts.offline;
 const window={SOFTGESTAO_CONFIG:{url:'https://sample.supabase.co',publicKey:'sb_publishable_example'},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener:(k,h)=>events[k]=h,location:{hash:opts.hash||''}};
 class Clock extends Date{static now(){return clock;}}
 const ctx={window,document:{getElementById:()=>app,createElement:t=>new Element(t),body},Intl,Date:Clock,Map,Set,Response,setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout:()=>{},URL,fetch:async(url,o)=>{
  const u=new URL(url),p=u.pathname;requests.push({url,o});
  if(p==='/auth/v1/token'){
   if(offline)throw Error('offline');
   if(opts.revoked&&u.searchParams.get('grant_type')==='refresh_token')return Response.json({},{status:400});
   return Response.json({access_token:'access-'+(++number),refresh_token:'refresh-'+(opts.prefix||'a')+number,expires_in:3600});
  }
  if(p==='/auth/v1/user')return Response.json({id:'user'});
  if(p.endsWith('sg_members'))return Response.json([{role:opts.role|| (opts.area==='cliente'?'client':'admin')}]);
  if(p.endsWith('client-access'))return Response.json({access:[]});
  if(p.endsWith('admin-alerts'))return Response.json({alerts:[],configured:true,device_registered:!!opts.push});
  if(p.endsWith('sg_clients')&&opts.area==='cliente')return Response.json([{id:'c',name:'Cliente',active:true}]);
  if(p==='/auth/v1/logout')return new Response(null,{status:204});
  return Response.json([]);
 }};
 if(opts.push){ctx.navigator={serviceWorker:{register:async()=>({}),ready:Promise.resolve({pushManager:{getSubscription:async()=>({endpoint:'https://fcm.googleapis.com/fcm/send/test'})}})},standalone:true};ctx.Notification={permission:'granted'};const original=ctx.fetch;ctx.fetch=async(u,o)=>u.includes('/admin-alerts')&&JSON.parse(o.body).action==='test'?(requests.push({url:u,o}),Response.json({accepted:true})):original(u,o);}
 vm.runInNewContext(code,ctx);
 return {app,requests,timers,events,store,advance:ms=>clock+=ms,online:()=>offline=false,find:t=>all(app,n=>n.textContent===t)[0],async login(){const f=all(app,n=>n.tagName==='FORM')[0];const [e,p]=all(f,n=>n.tagName==='INPUT');e.value='test@example.invalid';p.value='synthetic-password';await f.handlers.submit({preventDefault(){}});},async settle(){for(let i=0;i<6;i++)await tick();}};
}
test('admin guarda só refresh token, reabre sem senha e rotaciona a credencial',async()=>{
 const a=setup();await a.login();assert.equal(a.store.get(key),'refresh-a1');assert.equal(a.store.size,1);
 const b=setup(a.store,{prefix:'b',hash:'#alertas'});await b.settle();
 assert.ok(b.find('Alertas'));assert.ok(!b.requests.some(r=>r.url.includes('grant_type=password')));
 assert.equal(b.store.get(key),'refresh-b1');assert.equal(JSON.parse(b.requests[0].o.body).refresh_token,'refresh-a1');
 assert.ok(b.find('Central de alertas'));
});
test('renova sessão antes de expirar e logout apaga credencial local',async()=>{
 const a=setup();await a.login();a.advance(3600000);a.events.focus();await a.settle();assert.equal(a.store.get(key),'refresh-a2');
 await a.find('Sair').handlers.click();await a.settle();assert.equal(a.store.size,0);assert.ok(a.requests.some(r=>r.url.includes('/logout?scope=local')));
 assert.ok(a.find('Entrar'));
});
test('falha de internet preserva sessão, retentativa restaura e revogação exige novo login',async()=>{
 const store=new Map([[key,'refresh-existing']]);const a=setup(store,{offline:true});await a.settle();assert.equal(store.get(key),'refresh-existing');assert.ok(a.find('Tentar novamente'));a.online();await a.find('Tentar novamente').handlers.click();await a.settle();assert.ok(a.find('Início'));
 const b=setup(store,{revoked:true});await b.settle();assert.equal(store.size,0);assert.ok(b.find('Entrar'));
});
test('papel inválido não abre painel; cliente nunca guarda sessão administrativa',async()=>{
 const store=new Map([[key,'refresh-existing']]);const a=setup(store,{role:'client'});await a.settle();assert.equal(store.size,0);assert.ok(a.find('Entrar'));
 const b=setup(new Map(),{area:'cliente'});await b.login();assert.equal(b.store.size,0);assert.ok(!b.requests.some(r=>r.url.includes('grant_type=refresh_token')));
});
test('alerta de abertura pelo ícone restaura sessão e teste só envia ao endpoint inscrito',async()=>{
 const a=setup(new Map([[key,'existing']]),{hash:'#alertas',push:true});await a.settle();await a.find('Configurar notificações').handlers.click();await a.settle();const btn=a.find('Enviar notificação de teste');assert.ok(btn);await btn.handlers.click();await a.settle();
 const sent=a.requests.find(r=>r.url.includes('/admin-alerts')&&JSON.parse(r.o.body).action==='test');assert.deepEqual(JSON.parse(sent.o.body),{action:'test',endpoint:'https://fcm.googleapis.com/fcm/send/test'});assert.ok(a.find('Teste aceito pelo serviço de notificações. Confira a central de notificações do celular.'));
});
