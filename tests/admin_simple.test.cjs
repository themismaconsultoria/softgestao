const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(process.argv[2]||require('node:path').resolve(__dirname,'../portal/app.js'),'utf8');
class E{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.textContent='';this.value='';this.attrs={};this.handlers={};this.dataset={};this.className='';this.isConnected=true;this.classList={add:(...c)=>this.className+=' '+c.join(' ')}}
 append(...x){this.children.push(...x)} replaceChildren(...x){this.children=x}
 setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}
 addEventListener(k,h){this.handlers[k]=h}focus(){} close(){this.open=false} showModal(){this.open=true}
 querySelector(s){return find(this,n=>n.tagName===s.toUpperCase())}
}
const all=(n,f)=>[...(f(n)?[n]:[]),...n.children.flatMap(c=>all(c,f))];const find=(n,f)=>all(n,f)[0];
const texts=n=>[n.textContent,...n.children.flatMap(texts)].join(' ');const tick=()=>new Promise(r=>setImmediate(r));
const cleanMonitor={version:1,scope:'platform',generatedAt:'2026-12-08T01:00:00Z',campaignSendingEnabled:false,externalAlertsSent:false,notices:[],queue:{overdue_simulations:0,paused_simulations:0,completed_simulations:0},pilot:{attempts:0,failed:0,uncertain:0,unconfirmed:0,conflicting:0,delivered:0},billing:{live_review:0,live_stuck:0,test_review:0}};
function setup(opts={}){
 const app=new E('div'),body=new E('body');body.dataset.area=opts.area||'admin';let calls=[];
 const key='sg-admin-refresh:https://sample.supabase.co',store=new Map(opts.area==='cliente'?[]:[[key,'refresh-old']]);
 const alerts=opts.alerts||[];
 const window={SOFTGESTAO_CONFIG:{url:'https://sample.supabase.co',publicKey:'sb_publishable_example'},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener(){},location:{hash:opts.hash||''},scrollTo(){},matchMedia:()=>({matches:false})};
 const ctx={window,document:{getElementById:()=>app,createElement:t=>new E(t),body},Intl,Date,Map,Set,Response,URL,setTimeout:(fn,ms)=>0,clearTimeout(){},fetch:async(u,o)=>{
  const url=new URL(u),p=url.pathname;calls.push({p,url,o});
  if(p==='/auth/v1/token')return Response.json({access_token:'access-new',refresh_token:'refresh-new',expires_in:3600});
  if(p==='/auth/v1/user')return Response.json({id:'user'});
  if(p.endsWith('sg_members'))return Response.json([{role:opts.area==='cliente'?'client':'admin'}]);
  if(p.endsWith('client-access'))return Response.json({access:[]});
  if(p.endsWith('sg_clients'))return Response.json([{id:'c',name:'Empresa',active:true}]);
  if(p.endsWith('sg_finance'))return Response.json(opts.finance||[]);
  if(p.endsWith('sg_tasks'))return Response.json(opts.tasks||[]);
  if(p.endsWith('sg_tickets'))return Response.json(opts.tickets||[]);
  if(p.endsWith('connect-commercial'))return opts.offline?Response.json({error:'unavailable'},{status:503}):Response.json({billing:{approved_orders:2,approved_amount_cents:12000,pending_orders:0,review_orders:0},companies:[{id:'c',name:'Empresa',status:'paid',ends_at:'2027-01-01'}],catalog:[]});
  if(p.endsWith('connect-overview'))return opts.offline?Response.json({error:'unavailable'},{status:503}):Response.json(cleanMonitor);
  if(p.endsWith('connect-support'))return Response.json({tickets:opts.support||[]});
  if(p.endsWith('admin-alerts'))return Response.json(JSON.parse(o.body||'{}').action==='test'?{accepted:true}:{alerts,configured:true,device_registered:!!opts.push});
  if(p==='/auth/v1/logout')return new Response(null,{status:204});
  return Response.json([]);
 }};
 if(opts.push){ctx.navigator={standalone:true,serviceWorker:{register:async()=>({}),ready:Promise.resolve({pushManager:{getSubscription:async()=>({endpoint:'https://fcm.googleapis.com/fcm/send/test'})}})}};ctx.Notification={permission:'granted'}} 
 vm.runInNewContext(code,ctx);return {app,calls,store,login:async()=>{const form=find(app,n=>n.tagName==='FORM');const [email,pw]=all(form,n=>n.tagName==='INPUT');email.value='synthetic@example.test';pw.value='synthetic-pass';await form.handlers.submit({preventDefault(){}});await tick();},find:t=>find(app,n=>n.textContent===t),text:()=>texts(app),click:async t=>{const b=find(app,n=>n.tagName==='BUTTON'&&n.textContent===t);assert.ok(b,t);await (b.onclick||b.handlers.click)();await tick();await tick();},settle:async()=>{for(let i=0;i<8;i++)await tick()}};
}
test('menu tem seis opções e somente quatro cartões de início; vendas reais, serviços e clientes separados',async()=>{
 const x=setup({finance:[{status:'Pago',amount:50}],tickets:[{status:'Aberto'}]});await x.settle();
 const nav=find(x.app,n=>n.tagName==='NAV');assert.deepEqual(nav.children.map(n=>n.textContent),['Início','Meus clientes','Produtos','Financeiro','Alertas','Configurações']);
 const cards=all(x.app,n=>n.className.includes('simple-card '));assert.equal(cards.length,4);
 assert.match(x.text(),/120,00/);assert.match(x.text(),/50,00/);assert.match(x.text(),/2 compras Connect/);assert.ok(x.find('Você tem itens para revisar'));assert.ok(!x.find('Funil comercial'));
});
test('não afirma sucesso quando consulta falha, não inventa zeros',async()=>{const x=setup({offline:true});await x.settle();assert.ok(x.find('Alguns dados não puderam ser confirmados'));assert.ok(!x.find('Tudo em ordem'));assert.match(x.text(),/Vendas Connect indisponíveis/);});
test('estado sem pendências é claramente delimitado; não promete envio real',async()=>{const x=setup();await x.settle();assert.ok(x.find('Tudo em ordem'));assert.match(x.text(),/Envios reais do Connect ainda não estão liberados/);});
test('produto só abre módulos solicitados, comercial e rascunhos continuam acessíveis',async()=>{
 const x=setup();await x.settle();const start=x.calls.length;await x.click('Produtos');assert.equal(x.calls.length,start);assert.ok(x.find('SoftGestão Connect'));assert.ok(!x.find('Gestão comercial do Connect'));await x.click('Clientes e planos');assert.ok(x.find('Gestão comercial do Connect'));assert.ok(x.find('Gerenciar acesso'));assert.ok(x.find('Rascunhos de planos'));await x.click('Rascunhos de planos');assert.ok(x.find('Planos comerciais'));await x.click('Voltar para Produtos');await x.click('Chamados de suporte');assert.ok(x.find('Suporte do Connect'));assert.ok(!x.find('Monitoramento do Connect'));});
test('alertas novos aparecem primeiro, configurações e histórico ficam recolhidos',async()=>{
 const x=setup({hash:'#alertas',alerts:[{id:'one',kind:'purchase',read:true,title:'Compra antiga',detail:'info',source:'connect',created_at:'2026-12-08T00:00:00Z'},{id:'two',kind:'incident',read:false,title:'Problema novo',detail:'verificar',source:'connect',created_at:'2026-12-08T00:00:00Z'}]});await x.settle();assert.ok(x.find('Problema novo'));assert.ok(x.find('Histórico de alertas lidos (1)'));assert.ok(!x.find('Instalar no celular'));await x.click('Configurar notificações');assert.ok(x.find('Notificações neste aparelho'));assert.ok(x.find('Instalar no celular'));assert.ok(!x.find('Central de alertas'));});
test('atalhos preservam todas as ferramentas antigas sem lotar o menu',async()=>{const x=setup();await x.settle();await x.click('Meus clientes');for(const n of ['Projetos','Propostas','Contratos','Comercial','Documentos','Suporte de serviços'])assert.ok(x.find(n),n);await x.click('Financeiro');assert.ok(x.find('Mensalidades'));assert.ok(x.find('Relatórios'));assert.ok(x.find('Despesas'));await x.click('Início');assert.ok(x.find('Agenda'));assert.ok(x.find('Pendências'));});

test('sessão lembrada, atalho do push e teste do aparelho continuam funcionais',async()=>{const x=setup({hash:'#alertas',push:true});await x.settle();assert.ok(x.find('Central de alertas'));assert.ok(!x.calls.some(r=>r.url.searchParams.get('grant_type')==='password'));assert.equal(x.store.get('sg-admin-refresh:https://sample.supabase.co'),'refresh-new');await x.click('Configurar notificações');assert.ok(x.find('Notificações ativadas neste aparelho.'));await x.click('Enviar notificação de teste');assert.ok(x.calls.some(r=>r.p.endsWith('admin-alerts')&&JSON.parse(r.o.body).action==='test'));assert.ok(x.find('Teste aceito pelo serviço de notificações. Confira a central de notificações do celular.'));});
test('portal do cliente preserva menu anterior e não consulta APIs de administração',async()=>{const x=setup({area:'cliente'});await x.login();await x.settle();const nav=find(x.app,n=>n.tagName==='NAV');assert.deepEqual(nav.children.map(n=>n.textContent),['Hoje','Meus projetos','Pagamentos','Documentos','Suporte']);assert.equal(x.store.size,0);assert.ok(!x.calls.some(r=>r.p.includes('connect-')||r.p.endsWith('admin-alerts')));});
