'use strict';
(() => {
 const app = document.getElementById('app');
 const area = document.body.dataset.area;
 const admin = area === 'admin';
 const cfg = window.SOFTGESTAO_CONFIG || {};
 const valid = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.url || '') && /^(sb_publishable_|eyJ)/.test(cfg.publicKey || '');
 const day = () => {const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;};
 const money = v => Number(v || 0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const date = v => v ? v.slice(0,10).split('-').reverse().join('/') : 'Sem data';
 const el = (tag,cls,txt) => { const e=document.createElement(tag); if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e; };
 const add = (parent,...children) => { parent.append(...children);return parent; };
 const button=(label,fn,primary=false)=>{const b=el('button','btn'+(primary?' primary':''),label);b.type='button';b.addEventListener('click',fn);return b;};
 const link=(label,href)=>{const a=el('a','btn',label);a.href=href;return a;};
 const logo=()=>{const i=el('img');i.src='/assets/softgestao-logo-small.webp';i.alt='SoftGestão';i.width=48;i.height=48;return i;};
 let session=null,member=null, data={},view='Hoje', main, nav, notice, dialog, mobileMenu, saving=false;
 let saasRender=0, alertsRender=0, installPrompt=null, pwaRegistration=null;
 const hasBrowser=typeof navigator!=='undefined';
 if(admin&&hasBrowser&&'serviceWorker' in navigator){
  pwaRegistration=navigator.serviceWorker.register('/admin/sw.js',{scope:'/admin/'}).then(()=>navigator.serviceWorker.ready).catch(()=>null);
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;if(session&&view==='Notificações')render();});
  window.addEventListener('appinstalled',()=>{installPrompt=null;if(session&&view==='Notificações')render();});
  window.addEventListener('hashchange',()=>{if(session&&member?.role==='admin'&&window.location.hash==='#alertas')change('Alertas');});
 }
 let expiryTimer, accessMap=new Map(), accessReady=false;
 const sessionKey='sg-admin-refresh:'+cfg.url;
 let refreshFlight=null, authGeneration=0, remembered=false, userId=null;
 const loadRefresh=()=>{if(!admin)return null;try{return window.localStorage?.getItem(sessionKey)||null;}catch{return null;}};
 const saveRefresh=token=>{if(!admin||typeof token!=='string'||!token)return;try{window.localStorage?.setItem(sessionKey,token);remembered=loadRefresh()===token;}catch{remembered=false;}};
 const forgetRefresh=()=>{if(admin)try{window.localStorage?.removeItem(sessionKey);}catch{}remembered=false;};
 const authError=(message,status)=>Object.assign(new Error(message),{status});
 const invalidAuth=e=>[400,401,403].includes(e?.status);
 const expiryOf=t=>Date.now()+Math.max(1,Number(t.expires_in)||3600)*1000;
 const withRefreshLock=fn=>hasBrowser&&navigator.locks?.request?navigator.locks.request(sessionKey,fn):fn();
 const tables={clients:'sg_clients',projects:'sg_projects',finance:'sg_finance',tickets:'sg_tickets',tasks:'sg_tasks',leads:'sg_leads',proposals:'sg_proposals',contracts:'sg_contracts',expenses:'sg_expenses',recurring:'sg_recurring'};
 const adminNav=[['Hoje','Início'],['Clientes','Meus clientes'],['Produtos SaaS','Produtos'],['Financeiro','Financeiro'],['Alertas','Alertas'],['Configurações','Configurações']];
 const sections=admin?adminNav.map(([key])=>key):['Hoje','Meus projetos','Pagamentos','Documentos','Suporte'];
 const sectionParent={Projetos:'Clientes',Comercial:'Clientes',Propostas:'Clientes',Contratos:'Clientes',Documentos:'Clientes',Suporte:'Clientes',Mensalidades:'Financeiro',Relatórios:'Financeiro',Agenda:'Hoje',Pendências:'Hoje','Connect comercial':'Produtos SaaS','Connect suporte':'Produtos SaaS','Connect diagnóstico':'Produtos SaaS','Connect rascunhos':'Produtos SaaS','Notificações':'Configurações'};
 const adminTitle={'Hoje':'Início','Clientes':'Meus clientes','Produtos SaaS':'Produtos','Connect comercial':'Clientes e planos','Connect suporte':'Suporte do Connect','Connect diagnóstico':'Diagnóstico do Connect','Connect rascunhos':'Rascunhos de planos','Notificações':'Notificações e aplicativo'};
 const navTitle=v=>adminTitle[v]||v;
 const clientName=id=>data.clients?.find(x=>x.id===id)?.name||'Cliente';
 const clientOptions=()=>data.clients.filter(x=>x.active).map(x=>[x.id,x.name]);
 const statuses={projects:['Planejado','Em andamento','Aguardando cliente','Concluído'],finance:['A receber','Pago','Cancelado'],tickets:['Aberto','Em atendimento','Resolvido'],tasks:['Pendente','Concluída'],leads:['Novo','Em negociação','Proposta enviada','Ganho','Perdido'],proposals:['Rascunho','Enviada','Aceita','Recusada','Expirada'],contracts:['Em preparação','Aguardando assinatura','Vigente','Encerrado','Cancelado'],expenses:['A pagar','Pago','Cancelado']};
 const cfgFields={
 clients:[['name','Nome do cliente','text',true],['email','E-mail','email'],['phone','WhatsApp','tel'],['active','Ativo','select',true,()=>[['true','Sim'],['false','Não']]]],
 projects:[['client_id','Cliente','select',true,clientOptions],['title','Nome do projeto','text',true],['status','Situação','select',true,()=>statuses.projects],['progress','Progresso (%)','number',true],['due_date','Prazo','date'],['next_step','Próximo passo (visível ao cliente)','textarea']],
 finance:[['client_id','Cliente','select',true,clientOptions],['title','Descrição da cobrança','text',true],['amount','Valor (R$)','number',true],['due_date','Vencimento','date',true],['status','Situação','select',true,()=>statuses.finance]],
 tickets:[['client_id','Cliente','select',true,clientOptions],['title','Assunto','text',true],['message','Mensagem','textarea',true],['status','Situação','select',true,()=>statuses.tickets],['response','Resposta ao cliente','textarea']],
 tasks:[['title','O que precisa fazer?','text',true],['category','Tipo','select',true,()=>['Tarefa','Reunião','Entrega','Retorno']],['due_date','Data','date'],['due_time','Horário','time'],['priority','Prioridade','select',true,()=>['Normal','Alta']],['status','Situação','select',true,()=>statuses.tasks]],
 leads:[['name','Nome do contato','text',true],['contact','Contato','text'],['service','Serviço de interesse','text'],['status','Etapa','select',true,()=>statuses.leads],['due_date','Data do próximo contato','date'],['next_step','Próxima ação','textarea']],
 proposals:[['name','Empresa ou interessado','text',true],['title','Título da proposta','text',true],['scope','O que será entregue','textarea',true],['exclusions','Fora do escopo','textarea'],['amount','Valor total (R$)','number',true],['payment_terms','Condições de pagamento','textarea'],['due_date','Validade da proposta','date'],['status','Situação','select',true,()=>statuses.proposals]],
 contracts:[['client_id','Cliente','select',true,clientOptions],['title','Contrato ou serviço','text',true],['start_date','Início','date',true],['due_date','Término','date'],['amount','Valor (R$)','number',true],['status','Situação','select',true,()=>statuses.contracts],['notes','Observações internas','textarea']],
 expenses:[['title','Descrição','text',true],['category','Categoria','select',true,()=>['Infraestrutura','Marketing','Fornecedores','Tributos','Operacional','Outros']],['amount','Valor (R$)','number',true],['due_date','Vencimento','date',true],['status','Situação','select',true,()=>statuses.expenses]],
 recurring:[['client_id','Cliente','select',true,clientOptions],['title','Serviço mensal','text',true],['amount','Valor mensal (R$)','number',true],['due_date','Próximo vencimento','date',true],['billing_day','Dia habitual (1–31)','number',true],['active','Ativo','select',true,()=>[['true','Sim'],['false','Não']]]]
 };
 async function req(path,{method='GET',body,token,prefer}={}) {
  if(admin&&member&&session&&!token&&!path.startsWith('/auth/'))await ensureFresh();
  const headers={apikey:cfg.publicKey,Accept:'application/json'};
  if(token||(!path.startsWith('/auth/v1/token')&&session?.access_token))headers.Authorization='Bearer '+(token||session.access_token);
  if(body!==undefined)headers['Content-Type']='application/json';if(prefer)headers.Prefer=prefer;
  const r=await fetch(cfg.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit'});
  if(!r.ok&&path.startsWith('/functions/v1/')){const err=await r.json().catch(()=>null);throw new Error(err?.error||'Não foi possível gerenciar o acesso agora.');}
  if(!r.ok)throw authError(r.status===401?'Sessão expirada ou credenciais inválidas.':r.status===403?'Você não tem permissão para esta ação.':'Não foi possível concluir. Confira os campos ou tente novamente.',r.status);
  const result=await r.text();return result?JSON.parse(result):null;
 }
 async function verifyUser(token){
  const user=await req('/auth/v1/user',{token});
  const rows=await req('/rest/v1/sg_members?select=role,client_id,must_change_password&user_id=eq.'+encodeURIComponent(user.id),{token});
  const role=rows[0];if(!role||role.role!==(admin?'admin':'client'))throw authError('Acesso não autorizado para esta área.',403);
  return {id:user.id,role};
 }
 function scheduleRefresh(delay){
  clearTimeout(expiryTimer);
  if(!admin||!session?.refresh_token)return;
  expiryTimer=setTimeout(()=>{if(!session)return;ensureFresh(true).catch(()=>{});},delay??Math.max(1000,session.expiresAt-Date.now()-60000));
 }
 function resetAuth(message=''){
  ++authGeneration;refreshFlight=null;clearTimeout(expiryTimer);forgetRefresh();session=null;member=null;userId=null;data={};accessMap=new Map();accessReady=false;
  if(dialog?.open)dialog.close();login(message);
 }
 async function ensureFresh(force=false){
  if(!admin||!session?.refresh_token)return;
  if(remembered&&!loadRefresh()){resetAuth('Sessão encerrada.');throw authError('Entre novamente.',401);}
  if(!force&&session.expiresAt>Date.now()+60000)return;
  if(refreshFlight)return refreshFlight;
  const active=session,generation=authGeneration;
  const job=withRefreshLock(async()=>{
   if(active!==session||generation!==authGeneration)throw authError('Sessão encerrada.',401);
   const token=loadRefresh()||active.refresh_token;
   const next=await req('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:token}});
   if(active!==session||generation!==authGeneration)throw authError('Sessão encerrada.',401);
   if(remembered&&!loadRefresh())throw authError('Sessão encerrada.',401);
   if(!next?.access_token||!next?.refresh_token)throw authError('Sessão inválida.',401);
   if(next.user?.id&&next.user.id!==userId)throw authError('A conta mudou. Entre novamente.',403);
   saveRefresh(next.refresh_token);
   const verified=await verifyUser(next.access_token);
   if(active!==session||generation!==authGeneration)throw authError('Sessão encerrada.',401);
   if(userId!==verified.id)throw authError('A conta mudou. Entre novamente.',403);
   Object.assign(active,next,{expiresAt:expiryOf(next)});member=verified.role;saveRefresh(next.refresh_token);scheduleRefresh();
  });
  refreshFlight=job;
  try{await job;}catch(e){
   if(active===session&&generation===authGeneration){
    if(invalidAuth(e))resetAuth('Sua sessão foi encerrada. Entre novamente.');
    else scheduleRefresh(15000);
   }
   throw e;
  }finally{if(refreshFlight===job)refreshFlight=null;}
 }
 async function openSession(tokens,restoring=false){
  const verified=await verifyUser(tokens.access_token);
  session=Object.assign(tokens,{expiresAt:expiryOf(tokens)});member=verified.role;userId=verified.id;
  if(admin&&!restoring)saveRefresh(tokens.refresh_token);
  if(!admin&&member.must_change_password){clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>logout(),Math.max(1000,(session.expires_in||3600)*1000-3000));passwordChange(true);return;}
  await reload();
  if(!admin&&!data.clients.length)throw new Error('Seu acesso está desativado. Entre em contato com a SoftGestão.');
  view=admin&&window.location?.hash==='#alertas'?'Alertas':'Hoje';shell();render();
  if(admin&&session.refresh_token)scheduleRefresh();else{clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>logout(),Math.max(1000,Math.min(3600000,(session.expires_in||3600)*1000-3000)));}
 }
 async function connect(email,password){
  const tokens=await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  await openSession(tokens);
 }
 async function restoreSession(){
  if(!valid||!admin||!loadRefresh()){login();return;}
  const generation=++authGeneration;
  const panel=el('main','login');panel.id='main';add(panel,logo(),el('h1','','Abrindo seu painel…'),el('p','muted','Restabelecendo sua sessão protegida.'));app.replaceChildren(panel);
  try{
   const tokens=await withRefreshLock(async()=>{
    const token=loadRefresh();if(!token)throw authError('Sessão encerrada.',401);
    const next=await req('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:token}});
    if(generation!==authGeneration||!loadRefresh())throw authError('Sessão encerrada.',401);
    if(!next?.access_token||!next?.refresh_token)throw authError('Sessão inválida.',401);
    // O Auth rotaciona o refresh token. Guarde o novo antes de consultar os dados.
    saveRefresh(next.refresh_token);
    return next;
   });
   if(generation!==authGeneration||!loadRefresh())throw authError('Sessão encerrada.',401);
   await openSession(tokens,true);
  }catch(e){
   if(generation!==authGeneration)return;
   session=null;member=null;userId=null;data={};clearTimeout(expiryTimer);
   if(invalidAuth(e)){resetAuth('Sua sessão foi encerrada. Entre novamente.');return;}
   panel.replaceChildren(logo(),el('h1','','Não foi possível conectar'),el('p','muted','Confira sua internet e tente novamente. Sua sessão continua salva neste aparelho.'),button('Tentar novamente',restoreSession,true),button('Sair',logout));app.replaceChildren(panel);
  }
 }
 if(admin&&typeof window.addEventListener==='function'){
  window.addEventListener('focus',()=>{if(session&&member)ensureFresh().catch(()=>{});});
  window.addEventListener('storage',e=>{if(e.key===sessionKey&&e.newValue===null&&session&&!loadRefresh())resetAuth('Sessão encerrada.');});
  if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session&&member)ensureFresh().catch(()=>{});});
 }
 async function reload(){
  const keys=admin?Object.keys(tables):['clients','projects','finance','tickets'];
  const pairs=await Promise.all(keys.map(async k=>{
   let all=[];for(let offset=0;;offset+=500){const arr=await req('/rest/v1/'+tables[k]+'?select=*&order=created_at.desc,id.asc&limit=500&offset='+offset); all=all.concat(arr);if(arr.length<500)break;}return [k,all];
  }));data=Object.fromEntries(pairs);
  if(admin){try{const result=await accessRequest('status');accessMap=new Map(result.access.map(x=>[x.client_id,x]));accessReady=true;}catch{accessReady=false;accessMap=new Map();}}
 }
 async function logout(){const token=session?.access_token;resetAuth();if(token)try{await req('/auth/v1/logout'+(admin?'?scope=local':''),{method:'POST',token});}catch{}}
 function login(message=''){
  app.replaceChildren();const m=el('main','login');m.id='main';
  add(m,logo(),el('div','tag',admin?'ACESSO ADMINISTRATIVO':'ÁREA DO CLIENTE'),el('h1','',admin?'Sua empresa, em ordem.':'Acompanhe seu projeto.'),el('p','muted',admin?'Entre para organizar clientes, prazos e recebimentos.':'Veja o andamento, os pagamentos e fale com a SoftGestão.'));
  const alert=el('p','notice'+(message?' error':''),message);alert.setAttribute('role','status');m.append(alert);
  if(!valid){alert.textContent='A área está sendo preparada. O acesso ficará disponível após a configuração do banco de dados e dos usuários autorizados.';}
  else {
   const form=el('form');const email=el('input');email.type='email';email.required=true;email.autocomplete='username';const pw=el('input');pw.type='password';pw.required=true;pw.autocomplete='current-password';
   const go=el('button','btn primary','Entrar');go.type='submit';
   add(form,add(el('label','field'),el('span','','E-mail'),email),add(el('label','field'),el('span','','Senha'),pw),go);
   form.addEventListener('submit',async e=>{e.preventDefault();go.disabled=true;go.textContent='Entrando…';alert.textContent='';try{await connect(email.value,pw.value);}catch(err){session=null;member=null;userId=null;data={};clearTimeout(expiryTimer);if(admin&&invalidAuth(err))forgetRefresh();alert.textContent=err.message;alert.className='notice error';}finally{pw.value='';go.disabled=false;go.textContent='Entrar';}});
   m.append(form);
  }
  add(m,el('p','muted','Precisa de um acesso? Fale com a SoftGestão pelo site.'),link('Voltar ao site','/'));app.append(m);
 }
 function shell(){
  app.replaceChildren();
  const layout=el('div','layout'),side=el('aside');nav=el('nav');nav.setAttribute('aria-label','Menu principal');
  side.append(add(el('div','brand'),logo(),add(el('div','','SoftGestão'),el('small','',admin?'Administração':'Área do cliente'))));
  if(admin){
   mobileMenu=button('☰ Menu',()=>setMobileMenu(mobileMenu.getAttribute('aria-expanded')!=='true'));
   mobileMenu.className='btn mobile-menu';mobileMenu.setAttribute('aria-expanded','false');mobileMenu.setAttribute('aria-controls','admin-navigation admin-session');
   nav.id='admin-navigation';side.append(mobileMenu);
   side.addEventListener('keydown',e=>{if(e.key==='Escape'&&mobileMenu.getAttribute('aria-expanded')==='true'){setMobileMenu(false);mobileMenu.focus();}});
  }
  const bottom=add(el('div','side-bottom'),...(!admin?[button('Alterar senha',()=>passwordChange(false))]:[]),button('Sair',logout),el('p','muted','Sessão protegida'));if(admin)bottom.id='admin-session';
  add(side,nav,bottom);
  main=el('main','workspace');main.id='main';main.tabIndex=-1;
  dialog=el('dialog');dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});add(layout,side,main);add(app,layout,dialog);
  for(const s of sections){const b=el('button','',admin?navTitle(s):s);b.type='button';b.dataset.section=s;b.onclick=()=>change(s);nav.append(b);}
 }
 function box(title,...children){return add(el('section','box'),el('h2','',title),...children);}
 function metric(title,value,description){return add(el('div','card'),el('small','',title),el('strong','',value),el('small','',description));}
 function chart(title,rows){
  const max=Math.max(1,...rows.map(r=>r[1]));const panel=box(title);
  if(rows.every(r=>!r[1])){panel.append(el('p','empty','Os gráficos aparecem conforme os dados forem registrados.'));return panel;}
  for(const [label,value] of rows){const p=el('progress');p.max=max;p.value=value;p.setAttribute('aria-label',label+': '+value);panel.append(add(el('div','chartrow'),el('span','',label),p,el('strong','',String(value))));}return panel;
 }
 function info(label,value){return el('p','',label+': '+(value||'Não informado'));}
 function list(items,empty,create){const wrap=el('div','list');if(!items.length)wrap.append(el('p','empty',empty));else for(const x of items)wrap.append(create(x));return wrap;}
 function item(kind,x){
  const title=x.title||x.name;const detail=add(el('div'),el('h3','',title));
  if(kind==='clients'){const a=accessMap.get(x.id);add(detail,info('E-mail',x.email),info('WhatsApp',x.phone),el('span','tag '+(!x.active?'bad':a&&!a.must_change_password?'good':'warn'),!x.active?'Bloqueado':!accessReady?'Acesso não verificado':a?(a.must_change_password?'Aguardando primeiro acesso':'Acesso liberado'):'Sem login'));}
  if(kind==='projects'){if(admin)detail.append(info('Cliente',clientName(x.client_id)));const p=el('progress');p.max=100;p.value=x.progress;p.setAttribute('aria-label','Progresso: '+x.progress+'%');add(detail,el('span','tag',x.status),add(el('div','progress-label'),el('p','','Progresso'),el('strong','',x.progress+'%')),p,info('Próximo passo',x.next_step),info('Prazo',date(x.due_date)),info('Última atualização',date(x.updated_at)));}
  if(kind==='finance')add(detail,admin?info('Cliente',clientName(x.client_id)):el('p','','Cobrança'),el('strong','',money(x.amount)),info('Vencimento',date(x.due_date)),el('span','tag',x.status==='A receber'&&x.due_date<day()?'Vencido':x.status));
  if(kind==='tickets')add(detail,admin?info('Cliente',clientName(x.client_id)):el('p','','Chamado'),el('span','tag',x.status),info('Mensagem',x.message),info('Resposta',x.response));
  if(kind==='tasks')add(detail,info('Tipo',x.category),info('Data',date(x.due_date)+(x.due_time?' · '+x.due_time.slice(0,5):'')),el('span','tag',x.priority+' · '+x.status));
  if(kind==='leads')add(detail,info('Contato',x.contact),info('Serviço',x.service),info('Próxima ação',x.next_step),info('Data',date(x.due_date)),el('span','tag',x.status));
  if(kind==='proposals')add(detail,info('Interessado',x.name),el('strong','',money(x.amount)),info('Validade',date(x.due_date)),el('span','tag',x.status));
  if(kind==='contracts')add(detail,info('Cliente',clientName(x.client_id)),info('Início',date(x.start_date)),info('Término',date(x.due_date)),el('strong','',money(x.amount)),el('span','tag',x.status));
  if(kind==='expenses')add(detail,info('Categoria',x.category),el('strong','',money(x.amount)),info('Vencimento',date(x.due_date)),el('span','tag',x.status));
  if(kind==='recurring')add(detail,info('Cliente',clientName(x.client_id)),el('strong','',money(x.amount)),info('Próximo vencimento',date(x.due_date)),el('span','tag',x.active?'Ativo':'Pausado'));
  const card=add(el('article','item'),detail);
  if(admin)card.append(add(el('div','row'),...(kind==='clients'?[button('Gerenciar acesso',()=>manageAccess(x),true),button('Prévia do cliente',()=>previewClient(x))]:[]),...(kind==='proposals'?[button('Gerar PDF',()=>proposalPDF(x),true)]:[]),...(kind==='recurring'&&x.active?[button('Gerar cobrança',()=>generateCharge(x),true)]:[]),button(kind==='projects'?'Atualizar':'Editar',()=>edit(kind,x))));
  return card;
 }
 function today(){
  if(!admin){
   const my=data.clients[0];return [box('Olá, '+my.name+'!',el('p','muted','Aqui está o que acontece com seu projeto.'),add(el('div','row'),button('Ver meus projetos',()=>change('Meus projetos'),true),button('Solicitar suporte',()=>edit('tickets')))),box('Projetos',list(data.projects,'Ainda não há projetos cadastrados.',x=>item('projects',x))),box('Pagamentos',list(data.finance.filter(x=>x.status==='A receber'),'Nenhum pagamento pendente.',x=>item('finance',x)))];
  }
  return simpleHome();
 }
 // Somente indicadores de negócio, nunca dados de teste misturados a vendas.
 function simpleCard(title,value,description,fn,kind=''){
  const b=el('button','card simple-card '+kind);b.type='button';
  const val=el('strong','',value),desc=el('small','',description);
  add(b,el('span','simple-label',title),val,desc);b.addEventListener('click',fn);
  return {node:b,value:val,description:desc};
 }
 function simpleHome(){
  const owner=userId,generation=authGeneration;
  const paid=data.finance.filter(x=>x.status==='Pago').reduce((n,x)=>n+Number(x.amount||0),0);
  const clients=data.clients.filter(x=>x.active).length;
  const today=day();
  const due=data.finance.filter(x=>x.status==='A receber'&&x.due_date&&x.due_date<today).length;
  const tickets=data.tickets.filter(x=>x.status!=='Resolvido').length;
  const tasks=data.tasks.filter(x=>x.status==='Pendente'&&(x.priority==='Alta'||x.due_date&&x.due_date<=today)).length;
  const local=due+tickets+tasks;
  const sales=simpleCard('Vendas','—','Serviços pagos: '+money(paid),()=>change('Financeiro'),'sales');
  const people=simpleCard('Clientes ativos',String(clients),'Clientes de serviços',()=>change('Clientes'),'people');
  const problems=simpleCard('Problemas',local?String(local):'—','Verificando pendências do Connect…',()=>change('Pendências'),'problems');
  const alerts=simpleCard('Alertas','—','Consultando novos avisos…',()=>change('Alertas'),'alerts');
  const cards=add(el('div','cards simple-cards'),sales.node,people.node,problems.node,alerts.node);
  const state=add(el('section','simple-state'),el('span','simple-status-icon','●'),add(el('div'),el('h2','','Verificando sua empresa…'),el('p','muted','Aguarde a consulta dos indicadores.')));
  state.setAttribute('role','status');const title=state.querySelector('h2'),detail=state.querySelector('p');
  const current=()=>view==='Hoje'&&authGeneration===generation&&userId===owner&&!!session&&cards.isConnected;
  const safeCount=x=>Number.isSafeInteger(x)&&x>=0;
  const get=async(path)=>req(path);
  const fetches=[get('/functions/v1/connect-commercial'),get('/functions/v1/connect-overview?monitor=1'),get('/functions/v1/connect-support?status=open'),get('/functions/v1/connect-support?status=in_progress'),alertRequest('status')];
  const bounded=p=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Consulta demorada')),12000);Promise.resolve(p).then(v=>{clearTimeout(timer);resolve(v)},e=>{clearTimeout(timer);reject(e)})});
  Promise.allSettled(fetches.map(bounded)).then(results=>{
   if(!current())return;
   const value=i=>results[i].status==='fulfilled'?results[i].value:null;
   const commercial=value(0),mon=value(1),open=value(2),progress=value(3),a=value(4);
   const bill=commercial?.billing,validSales=bill&&safeCount(bill.approved_orders)&&safeCount(bill.approved_amount_cents);
   if(validSales){sales.value.textContent=money(bill.approved_amount_cents/100);sales.description.textContent=bill.approved_orders+' compras Connect · bruto confirmado. Serviços pagos: '+money(paid);}
   else sales.description.textContent='Vendas Connect indisponíveis · Serviços pagos: '+money(paid);
   if(Array.isArray(commercial?.companies)&&commercial.companies.length<=200){
    const active=commercial.companies.filter(c=>['paid','manual','trial'].includes(c.status)).length;
    people.description.textContent='Serviços · Connect: '+(commercial.companies.length===200?'ao menos ':'')+active+' acessos ativos';
   }
   const validMonitor=validConnectMonitor(mon);
   const validTickets=x=>Array.isArray(x?.tickets)&&x.tickets.length<=100;
   const openOK=validTickets(open),progressOK=validTickets(progress);
   const payIssues=validMonitor?mon.billing.live_review+mon.billing.live_stuck:0;
   const supportIssues=(openOK?open.tickets.length:0)+(progressOK?progress.tickets.length:0);
   const count=local+payIssues+supportIssues,complete=validMonitor&&openOK&&progressOK&&open.tickets.length<100&&progress.tickets.length<100;
   problems.value.textContent=complete?String(count):count?count+'+':'—';
   problems.description.textContent=complete?'Pendências de atendimento, cobranças e tarefas':'Consulta parcial · ver pendências';
   const alertsOK=Array.isArray(a?.alerts)&&a.alerts.every(x=>x&&typeof x.read==='boolean'&&['incident','purchase'].includes(x.kind));
   const unread=alertsOK?a.alerts.filter(x=>!x.read).length:0;
   const incidents=alertsOK?a.alerts.filter(x=>!x.read&&x.kind==='incident').length:0;
   alerts.value.textContent=alertsOK?String(unread):'—';alerts.description.textContent=alertsOK?'Não lidos entre os avisos recentes':'Avisos indisponíveis';
   if(count||incidents){state.classList.add('attention');title.textContent='Você tem itens para revisar';detail.textContent='Abra Problemas ou Alertas para ver o que precisa de atenção.';}
   else if(complete&&alertsOK&&validSales&&a.alerts.length<100){const pilotIssue=mon.pilot.failed||mon.pilot.uncertain||mon.pilot.unconfirmed||mon.pilot.conflicting;state.classList.add(pilotIssue?'attention':'ok');title.textContent=pilotIssue?'WhatsApp ainda em homologação':'Tudo em ordem';detail.textContent='Nenhuma pendência comercial nos registros consultados. Envios reais do Connect ainda não estão liberados.';}
   else{state.classList.add('attention');title.textContent='Alguns dados não puderam ser confirmados';detail.textContent='Atualize os dados para conferir novamente.';}
  }).catch(()=>{if(current()){title.textContent='Não foi possível verificar todos os indicadores';detail.textContent='Atualize os dados para tentar novamente.';}});
  return [cards,state];
 }
 function fold(title,...children){const d=el('details','simple-fold');d.append(el('summary','',title),add(el('div','fold-content'),...children));return d;}
 function categoryTools(title,links){return fold(title,add(el('div','row'),...links.map(([name,target])=>button(name,()=>change(target)))));}
 function settingsView(){
  main.append(box('Notificações e aplicativo',el('p','muted','Instalação no celular, avisos e teste de notificação.'),button('Configurar notificações',()=>change('Notificações'),true)),box('Minha sessão',el('p','muted','O painel mantém sua sessão neste aparelho quando possível.'),button('Sair da conta',logout)));
 }

 const pages={'Clientes':['clients','Novo cliente','Cadastro e contatos em um só lugar.'],'Projetos':['projects','Novo projeto','Atualize uma vez e o cliente vê o andamento.'],'Comercial':['leads','Novo contato','Leads, propostas e próximas ações.'],'Financeiro':['finance','Nova cobrança','Acompanhe valores e vencimentos, sem duplicar trabalho.'],'Suporte':['tickets','Novo chamado','Solicitações e respostas.'],'Agenda':['tasks','Nova tarefa','Organize os próximos passos.'],'Meus projetos':['projects',null,'Veja os prazos e próximos passos.'],'Pagamentos':['finance',null,'Consulte suas cobranças e pagamentos.'],'Propostas':['proposals','Nova proposta','Crie orçamentos profissionais e gere o PDF sem sair do painel.'],'Contratos':['contracts','Novo contrato','Registre vigências, valores e situação de assinatura.'],'Mensalidades':['recurring','Novo serviço mensal','Gere cobranças mensais sem duplicar o vencimento.'],'Documentos':[null,null,'Compartilhe arquivos com segurança.'],'Relatórios':[null,null,'Veja receitas, despesas e desempenho comercial.'],'Pendências':[null,null,'Prazos e ações que precisam da sua atenção.'],'Produtos SaaS':[null,null,'Gerencie os produtos da SoftGestão em um único lugar.'],'Alertas':[null,null,'Receba avisos de compras e problemas, em qualquer lugar.']};
 Object.assign(pages,{'Configurações':[null,null,'Somente o essencial para seu acesso.'],'Notificações':[null,null,'Instale e configure os avisos do seu celular.'],'Connect comercial':[null,null,'Vendas, planos e acessos.'],'Connect suporte':[null,null,'Solicitações que precisam de atendimento.'],'Connect diagnóstico':[null,null,'Informações técnicas, somente quando precisar.'],'Connect rascunhos':[null,null,'Planejamento interno de planos.']});
 function setMobileMenu(open){if(!mobileMenu)return;mobileMenu.setAttribute('aria-expanded',String(open));mobileMenu.textContent=open?'✕ Fechar':'☰ Menu';}
 function change(v){view=v;if(admin)setMobileMenu(false);render();main.focus();if(admin&&window.matchMedia?.('(max-width: 920px)').matches)window.scrollTo({top:0,behavior:'instant'});}
 function render(msg=''){
  main.replaceChildren();Array.from(nav.children).forEach(b=>{if((admin?b.dataset.section:b.textContent)===(admin?(sectionParent[view]||view):view))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const row=el('header','top');add(row,add(el('div'),el('p','tag',admin?'GESTÃO SOFTGESTÃO':'SEU ATENDIMENTO'),el('h1','',admin?navTitle(view):view==='Hoje'?'Visão geral':view),el('p','muted',view==='Hoje'?(admin?'Tudo o que importa, em um só lugar.':'Informações atualizadas pela equipe.'):pages[view][2])),button('Atualizar dados',async()=>{if(admin&&(['Produtos SaaS','Alertas','Notificações','Configurações','Connect comercial','Connect suporte','Connect diagnóstico','Connect rascunhos'].includes(view))){render();return;}try{await reload();render('Dados atualizados.');}catch(e){show(e.message,true);}}));
  notice=el('p','notice',msg);notice.setAttribute('role','status');add(main,row,notice);
  if(admin&&sectionParent[view])main.append(add(el('div','simple-back'),button('Voltar para '+navTitle(sectionParent[view]),()=>change(sectionParent[view]))));
  if(view==='Hoje'){main.append(...today());if(admin)main.append(categoryTools('Agenda e outras tarefas',[['Agenda','Agenda'],['Pendências','Pendências']]));return;}
  if(view==='Documentos'){documentsView();return;}
  if(admin&&['Produtos SaaS','Connect comercial','Connect suporte','Connect diagnóstico','Connect rascunhos'].includes(view)){saasView();return;}
  if(admin&&['Alertas','Notificações'].includes(view)){alertsView();return;}
  if(admin&&view==='Configurações'){settingsView();return;}
  if(admin&&view==='Comercial'){kanban();return;}
  if(admin&&view==='Financeiro'){financeView();return;}
  if(admin&&view==='Relatórios'){reportsView();return;}
  if(admin&&view==='Pendências'){pendingView();return;}
  if(admin&&view==='Agenda'){calendarView();return;}
  if(admin&&view==='Clientes')main.append(fold('Como liberar o painel do cliente',el('p','muted','1. Cadastre nome e e-mail. 2. Clique em Gerenciar acesso e gere a senha inicial. 3. Envie os dados diretamente ao cliente. Ele definirá a própria senha ao entrar.')));
  if(admin&&view==='Clientes')main.append(categoryTools('Outras ferramentas de clientes',[['Projetos','Projetos'],['Propostas','Propostas'],['Contratos','Contratos'],['Comercial','Comercial'],['Documentos','Documentos'],['Suporte de serviços','Suporte']]));
  const [kind,label]=pages[view];const header=el('div','row');if(label&&(admin||kind==='tickets'))header.append(button('+ '+label,()=>edit(kind),true));
  const search=el('input','search');search.type='search';search.placeholder='Buscar por nome ou assunto';search.setAttribute('aria-label','Buscar registros');const results=el('div');const draw=()=>{const q=search.value.toLocaleLowerCase('pt-BR');results.replaceChildren(list(data[kind].filter(x=>[x.name,x.title,x.status,admin&&x.client_id?clientName(x.client_id):''].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(q)),'Nenhum registro encontrado.',x=>item(kind,x)));};search.addEventListener('input',draw);draw();main.append(box(admin&&view==='Clientes'?'Meus clientes':'Registros',header,search,results));
 }

 const monitorLabels={
  payment_review:['Pagamento real em revisão','Confira os pedidos antes de liberar acesso.'],
  payment_stuck:['Checkout real sem conclusão','Revise a operação antes de criar outro pedido.'],
  pilot_failed:['Falha registrada no piloto','Teste com a Meta; não é campanha de cliente.'],
  pilot_uncertain:['Resultado incerto do piloto','Confira o histórico; não repita automaticamente.'],
  pilot_unconfirmed:['Piloto sem confirmação de entrega','Aceitação da API não confirma entrega.'],
  pilot_conflicting:['Eventos conflitantes no piloto','Confira os registros; não conclua que houve entrega.'],
  test_payment_review:['Pagamento de teste em revisão','Não representa venda real.'],
  simulation_overdue:['Campanhas simuladas atrasadas','Podem ser simuladas manualmente na fila.'],
  simulation_paused:['Campanhas simuladas pausadas','Revise a fila no Connect.']
 };
 const monitorRules={payment_review:['attention','real_billing','billing','live_review'],payment_stuck:['attention','real_billing','billing','live_stuck'],pilot_failed:['attention','real_pilot','pilot','failed'],pilot_uncertain:['attention','real_pilot','pilot','uncertain'],pilot_unconfirmed:['attention','real_pilot','pilot','unconfirmed'],pilot_conflicting:['attention','real_pilot','pilot','conflicting'],test_payment_review:['info','test_billing','billing','test_review'],simulation_overdue:['info','simulation','queue','overdue_simulations'],simulation_paused:['info','simulation','queue','paused_simulations']};
 function validConnectMonitor(d){
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  if(d?.version!==1||d.scope!=='platform'||!Number.isFinite(Date.parse(d.generatedAt))||d.campaignSendingEnabled!==false||d.externalAlertsSent!==false||!Array.isArray(d.notices)||d.notices.length>9)return false;
  if(!d.queue||!d.pilot||!d.billing||!['attempts','delivered'].every(k=>count(d.pilot[k]))||d.pilot.delivered>d.pilot.attempts||!count(d.queue.completed_simulations))return false;
  const seen=new Set();
  for(const n of d.notices){if(!n||typeof n.code!=='string'||!Object.hasOwn(monitorRules,n.code)||seen.has(n.code))return false;const [severity,kind,group,key]=monitorRules[n.code];if(n.severity!==severity||n.kind!==kind||!count(n.quantity)||n.quantity===0||n.quantity!==d[group][key])return false;seen.add(n.code);}
  return Object.entries(monitorRules).every(([code,[,,group,key]])=>count(d[group][key])&&(d[group][key]===0||seen.has(code)));
 }
 function connectMonitorBox(current){
  const status=el('p','notice','Consultando monitoramento…');status.setAttribute('role','status');
  const region=el('div','list');const card=box('Monitoramento do Connect',el('p','muted','Ocorrências consultadas no servidor. O piloto é de homologação; as campanhas não enviam mensagens reais.'),status,region,button('Abrir central de alertas',()=>change('Alertas')));
  (async()=>{
   try{
    const d=await req('/functions/v1/connect-overview?monitor=1');if(!current())return;
    if(!validConnectMonitor(d))throw Error('Resposta inválida.');
    status.textContent='Consultado em '+new Date(d.generatedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+'.';
    const groups=[['Operações reais de pagamento','real_billing'],['Piloto do WhatsApp (teste)','real_pilot'],['Simulações e pagamentos de teste','simulation','test_billing']];
    for(const [title,...kinds] of groups){
     const rows=d.notices.filter(n=>kinds.includes(n.kind));region.append(el('h3','',title));
     if(!rows.length)region.append(el('p','muted','Nenhuma pendência registrada nesta categoria.'));
     for(const n of rows){const [label,detail]=monitorLabels[n.code];region.append(add(el('article','item'),add(el('div'),el('h3','',label),el('p','muted',detail)),el('span','tag'+(n.kind==='real_billing'?' warn':''),String(n.quantity))));}
    }
    region.append(add(el('div','cards'),metric('Tentativas do piloto',d.pilot.attempts,'Envios de homologação registrados'),metric('Com evento de entrega ou leitura',d.pilot.delivered,'Confira possíveis eventos conflitantes'),metric('Campanhas simuladas',d.queue.completed_simulations,'Não representam envios reais')));
    region.append(el('p','muted','Esta consulta não gera notificações nem altera registros. Os avisos de compras e incidentes são tratados pela central de alertas.'));
   }catch{if(current()){status.textContent='Monitoramento indisponível. Atualize os dados para tentar novamente.';region.replaceChildren();}}
  })();
  return card;
 }
 // Apenas catálogo comercial interno. Nenhum dado de campanha ou assinante é copiado para este banco.
 function connectSupportBox(current){
  const statuses={open:'Aberto',in_progress:'Em atendimento',resolved:'Resolvido'},priorities={normal:'Normal',high:'Alta',urgent:'Urgente'};
  const status=el('p','notice','Consultando chamados…');status.setAttribute('role','status');
  const region=el('div','list'),detail=el('div'),filter=el('select');
  filter.setAttribute('aria-label','Filtrar chamados do Connect');
  for(const [value,label] of [['open','Abertos'],['in_progress','Em atendimento'],['resolved','Resolvidos'],['','Todos']]){const o=el('option','',label);o.value=value;filter.append(o);}
  const card=box('Suporte do Connect',el('p','muted','Chamados enviados por proprietários de empresas do Connect. O plano exibido corresponde ao momento da abertura.'),add(el('div','row'),filter,button('Atualizar',()=>load())),status,region,detail);
  let listSeq=0,detailSeq=0;
  const valid=t=>t&&/^[a-f0-9-]{36}$/i.test(t.id)&&typeof t.title==='string'&&typeof t.company_name==='string'&&Object.hasOwn(statuses,t.status)&&Object.hasOwn(priorities,t.priority)&&Number.isSafeInteger(t.revision)&&t.revision>0;
  const fmt=x=>new Date(x).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
  async function load(){
   const seq=++listSeq;++detailSeq;detail.replaceChildren();region.replaceChildren();status.textContent='Consultando chamados…';
   try{
    const d=await req('/functions/v1/connect-support'+(filter.value?'?status='+encodeURIComponent(filter.value):''));
    if(!current()||seq!==listSeq)return;
    if(!Array.isArray(d.tickets)||d.tickets.length>100||!d.tickets.every(valid))throw Error('Resposta inválida.');
    status.textContent=d.tickets.length===100?'100 chamados mais recentes deste filtro.':d.tickets.length+' chamado(s) neste filtro.';
    if(!d.tickets.length)region.append(el('p','muted','Nenhum chamado neste filtro.'));
    for(const t of d.tickets){
     region.append(add(el('article','item'),add(el('div'),el('h3','',t.title),el('p','',t.company_name+' · '+(priorities[t.priority])+' · '+statuses[t.status]),el('p','muted',fmt(t.updated_at))),button('Abrir chamado',()=>open(t.id))));
    }
   }catch(e){if(current()&&seq===listSeq)status.textContent=e.message;}
  }
  async function open(id){
   const seq=++detailSeq;detail.replaceChildren(el('p','notice','Consultando histórico…'));
   try{
    const d=await req('/functions/v1/connect-support?id='+encodeURIComponent(id));
    if(!current()||seq!==detailSeq)return;
    const t=d.ticket;if(!valid(t)||t.id!==id||!Array.isArray(d.events)||d.events.length>500)throw Error('Resposta inválida.');
    const hist=el('div','list');
    for(const x of d.events)hist.append(add(el('article','item'),add(el('div'),el('h3','',x.actor_type==='admin'?'Equipe SoftGestão':'Cliente'),el('p','muted',fmt(x.created_at)+' · '+(statuses[x.status]||'')+' · '+(priorities[x.priority]||'')),el('p','',x.message||'Situação atualizada'))));
    const form=el('form'),state=el('select'),prio=el('select'),message=el('textarea'),result=el('p','notice');
    state.setAttribute('aria-label','Situação');prio.setAttribute('aria-label','Prioridade');message.setAttribute('aria-label','Resposta ao cliente');message.maxLength=3000;message.rows=4;
    for(const [key,label] of Object.entries(statuses)){const o=el('option','',label);o.value=key;state.append(o);}
    for(const [key,label] of Object.entries(priorities)){const o=el('option','',label);o.value=key;prio.append(o);}
    state.value=t.status;prio.value=t.priority;result.setAttribute('role','status');
    const submit=el('button','btn primary','Salvar atualização');submit.type='submit';
    form.append(add(el('label','','Situação'),state),add(el('label','','Prioridade'),prio),add(el('label','','Resposta ao cliente (opcional)'),message),result,submit);
    form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;result.textContent='Salvando…';try{await req('/functions/v1/connect-support',{method:'POST',body:{action:'update',id:t.id,revision:t.revision,status:state.value,priority:prio.value,message:message.value}});if(current()&&seq===detailSeq){await load();await open(id)}}catch(err){if(current()&&seq===detailSeq)result.textContent=err.message;}finally{submit.disabled=false;}});
    detail.replaceChildren(box(t.title,el('p','',t.company_name),el('p','muted','Plano na abertura: '+t.plan+' · Assinatura: '+t.subscription_status),el('p','muted','Protocolo: '+t.id),el('h3','','Histórico'),hist,el('h3','','Atualizar chamado'),form,button('Fechar',()=>{++detailSeq;detail.replaceChildren()})));
   }catch(e){if(current()&&seq===detailSeq)detail.replaceChildren(el('p','notice',e.message));}
  }
  filter.addEventListener('change',load);load();return card;
 }

 function saasView(){
  if(!admin||member?.role!=='admin'||!session)return;
  const version=++saasRender, generation=authGeneration, owner=userId, target=view;
  const current=()=>view===target&&authGeneration===generation&&userId===owner&&!!session&&saasRender===version;
  const fmt=v=>new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
  const launch=link('Abrir SoftGestão Connect','https://softgestao-connect.ivoryfluke9.chatgpt.site/');
  launch.className='btn primary';launch.target='_blank';launch.rel='noopener noreferrer';
  if(target==='Produtos SaaS'){
   main.append(add(el('section','saas-hero'),add(el('div'),el('h2','','SoftGestão Connect'),el('p','muted','WhatsApp e automações em homologação.')),launch),
    box('Gerenciar Connect',add(el('div','simple-action-grid'),button('Clientes e planos',()=>change('Connect comercial'),true),button('Chamados de suporte',()=>change('Connect suporte')),button('Diagnóstico técnico',()=>change('Connect diagnóstico')))));
   return;
  }
  if(target==='Connect suporte'){main.append(connectSupportBox(current));return;}
  if(target==='Connect diagnóstico'){main.append(connectMonitorBox(current));}
  if(target==='Connect diagnóstico'){
  const states=[
   ['Ambiente e dados','Base própria do Connect. Sincronização hospedada ainda em validação.','Em validação'],
   ['Assinantes e acessos','Provisão e gestão de contas pelo painel central.','A integrar'],
   ['Pagamentos e planos','Os rascunhos abaixo não são preços publicados nem cobram clientes.','Em preparação'],
   ['Operação e relatórios','Indicadores de armazenamento e monitoramento separados de vendas e testes.','Consulta protegida']
  ];
  const statusBox=box('Visão do produto',el('p','muted','Etapas de implementação — não são resultados de monitoramento em tempo real.'));
  for(const [title,desc,status] of states)statusBox.append(add(el('article','item saas-state'),add(el('div'),el('h3','',title),el('p','',desc)),el('span','tag warn',status)));
  const liveStatus=el('p','notice','Consultando o Connect…');liveStatus.setAttribute('role','status');
  const liveArea=el('div');
  const overview=box('Dados do Connect',el('p','muted','Indicadores de armazenamento do ambiente privado. Espaços de trabalho não são assinantes nem vendas.'),liveStatus,liveArea);
  (async()=>{
   try{
    const d=await req('/functions/v1/connect-overview');
    if(!current())return;
    if(d?.version!==1||d.product!=='connect'||d.environment!=='private-development'||!Number.isSafeInteger(d.workspace_count)||d.workspace_count<0||!Number.isSafeInteger(d.workspaces_updated_7d)||d.workspaces_updated_7d<0||d.workspaces_updated_7d>d.workspace_count||!Number.isFinite(Date.parse(d.generated_at))||!(d.last_sync_at===null||Number.isFinite(Date.parse(d.last_sync_at)))||d.subscriptions!==null||d.confirmed_revenue!==null||d.real_messages!==null)throw Error('Resposta inválida');
    const fmt=v=>new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
    liveStatus.textContent='Dados consultados em '+fmt(d.generated_at)+'.';
    liveArea.append(add(el('div','cards'),metric('Espaços salvos',d.workspace_count,'Registros no banco do Connect'),metric('Atualizados em 7 dias',d.workspaces_updated_7d,'Espaços com sincronização recente')),el('p','muted','Última sincronização: '+(d.last_sync_at?fmt(d.last_sync_at):'Nenhuma registrada.')));
   }catch{if(current()){liveStatus.textContent='Integração de dados ainda indisponível. Nenhuma métrica foi estimada.';liveArea.replaceChildren();}}
  })();
  main.append(fold('Informações técnicas adicionais',overview,statusBox));return;
  }
  if(target==='Connect comercial'){
  const activeArea=el('div','list'),activeStatus=el('p','notice','Carregando gestão comercial…');
  activeStatus.setAttribute('role','status');
  const activeBox=box('Gestão comercial do Connect',el('p','muted','Configure planos e libere acessos manuais. Nenhuma ação gera cobrança ou registra venda.'),activeStatus,activeArea);
  main.append(activeBox,categoryTools('Planejamento interno',[['Rascunhos de planos','Connect rascunhos']]));
  (async()=>{
   try{
    const result=await req('/functions/v1/connect-commercial');if(!current())return;
    if(!Array.isArray(result.catalog)||!Array.isArray(result.companies))throw Error('Resposta inválida.');
    activeStatus.textContent='Dados reais do Connect. Acessos manuais não são assinaturas pagas. Compras de teste não entram nos indicadores.';
    if(result.billing){const b=result.billing;activeArea.append(add(el('div','cards'),metric('Compras confirmadas',b.approved_orders,'Pagamentos reais, sem testes'),metric('Valor bruto confirmado',money(b.approved_amount_cents/100),'Não deduz taxas do provedor'),metric('Aguardando pagamento',b.pending_orders,'Pedidos em aberto'),metric('Estornos ou revisão',b.review_orders,'Conferência necessária')));}
    const catalogArea=el('div','list');
    for(const p of result.catalog){catalogArea.append(add(el('article','item'),add(el('div'),el('h3','',p.name),el('p','muted',p.priceCents===null?'Preço a definir':money(p.priceCents/100)+' / mês'),el('p','muted',p.contacts+' contatos · '+p.campaigns+' campanhas · '+p.automations+' automações · '+p.deals+' oportunidades · '+p.seats+' pessoas')),button('Configurar',()=>connectCommercialEdit(p,null,result.catalog))));}
    activeArea.append(fold('Planos e preços',catalogArea),el('h3','','Empresas e acessos'));
    if(!result.companies.length)activeArea.append(el('p','empty','Nenhuma empresa cadastrada no Connect.'));
    const labels={development:'Desenvolvimento',trial:'Degustação',manual:'Acesso manual',paid:'Acesso pago',expired:'Expirado',suspended:'Suspenso',canceled:'Cancelado'};
    for(const c of result.companies){const row=add(el('article','item'),add(el('div'),el('h3','',c.name),el('span','tag',labels[c.status]||'Indisponível'),el('p','muted',c.ends_at?'Vencimento: '+fmt(c.ends_at):'Sem acesso comercial atribuído')),button('Gerenciar acesso',()=>connectCommercialEdit(null,c,result.catalog)));activeArea.append(row);}
    if(result.companies.length>=200)activeArea.append(el('p','muted','Exibindo as 200 empresas mais recentes.'));
   }catch{if(current()){activeStatus.textContent='Não foi possível consultar a gestão comercial agora. Atualize os dados.';activeArea.replaceChildren();}}
  })();
  return;
  }
  const plans=box('Planos comerciais',el('p','muted','Defina rascunhos de preço e descrição para análise interna. Eles não liberam acessos, publicam ofertas nem geram cobranças.'));
  const area=el('div','list'),status=el('p','notice','Carregando rascunhos…');status.setAttribute('role','status');add(plans,status,area);
  main.append(plans);
  (async()=>{
   try{
    const rows=await req('/rest/v1/sg_saas_plan_drafts?select=id,name,monthly_price,description,archived&product=eq.connect&order=created_at.desc&limit=100');
    if(!current())return;
    if(!Array.isArray(rows))throw new Error('Resposta inválida.');
    status.textContent=rows.length>=100?'Exibindo os 100 rascunhos mais recentes.':'';
    const create=button('+ Novo rascunho',()=>saasPlanEdit(null),true);area.append(add(el('div','row'),create));
    if(!rows.length)area.append(el('p','empty','Nenhum rascunho cadastrado. Comece pelo primeiro plano.'));
    for(const row of rows){area.append(add(el('article','item'),add(el('div'),el('h3','',row.name),el('strong','',money(row.monthly_price)+' / mês'),el('p','',row.description||'Sem descrição'),el('span','tag',row.archived?'Arquivado':'Rascunho')),button('Editar rascunho',()=>saasPlanEdit(row))));}
   }catch{if(current()){status.textContent='O catálogo protegido ainda não está disponível. Nenhum dado foi alterado.';status.className='notice';area.replaceChildren();}}
  })();
 }
 function connectCommercialEdit(plan,company,catalog){
  if(!admin||member?.role!=='admin'||!session)return;
  const currentSession=session;dialog.replaceChildren();
  const title=el('h2','',plan?'Configurar '+plan.name:'Gerenciar '+company.name);title.id='dialog-title';dialog.setAttribute('aria-labelledby',title.id);
  const form=el('form'),err=el('p','notice error');err.setAttribute('role','alert');
  const field=(label,input)=>add(el('label','field'),el('span','',label),input);
  const numeric=(value,min,max,step='1')=>{const input=el('input');input.type='number';input.min=String(min);input.max=String(max);input.step=step;input.value=value===null?'':String(value);return input;};
  const select=options=>{const input=el('select');for(const [id,name] of options){const option=el('option','',name);option.value=id;input.append(option);}return input;};
  let build;
  if(plan){
   const price=numeric(plan.priceCents===null?null:plan.priceCents/100,0,100000,'0.01');form.append(field('Preço mensal (R$) — deixe vazio para definir depois',price));
   const specs=[['contacts','Contatos',2000],['campaigns','Campanhas armazenadas',500],['automations','Automações armazenadas',500],['deals','Oportunidades',1000],['seats','Pessoas da equipe',100]];
   const fields={};for(const [key,label,max] of specs){fields[key]=numeric(plan[key],1,max);fields[key].required=true;form.append(field(label,fields[key]));}
   build=()=>({action:'configure_plan',planId:plan.id,priceCents:price.value===''?null:Math.round(Number(price.value)*100),...Object.fromEntries(specs.map(([key])=>[key,Number(fields[key].value)]))});
  }else{
   const action=select([['grant_manual','Liberar acesso manual'],['suspend','Suspender acesso'],['cancel','Cancelar acesso']]),selected=select(catalog.map(p=>[p.id,p.name])),days=numeric(30,1,366);days.required=true;
   const details=add(el('div'),field('Plano',selected),field('Dias de acesso',days));action.addEventListener('change',()=>{details.hidden=action.value!=='grant_manual';days.disabled=details.hidden;selected.disabled=details.hidden;});
   form.append(field('Ação',action),details,el('p','muted','Suspender ou cancelar preserva os dados em modo de consulta.'));
   build=()=>action.value==='grant_manual'?{action:action.value,companyId:company.id,planId:selected.value,days:Number(days.value)}:{action:action.value,companyId:company.id};
  }
  const save=el('button','btn primary','Confirmar alteração');save.type='submit';
  form.append(err,add(el('div','form-footer'),button('Voltar',()=>dialog.close()),save));
  add(dialog,title,el('p','muted','Ação administrativa sem cobrança. Alterações no catálogo afetam novas concessões; limites existentes são preservados.'),form);
  form.addEventListener('submit',async e=>{e.preventDefault();if(session!==currentSession)return;save.disabled=true;err.textContent='';try{await req('/functions/v1/connect-commercial',{method:'POST',body:build()});if(session!==currentSession)return;dialog.close();render('Gestão comercial atualizada.');}catch(e){err.textContent=e.message||'Não foi possível atualizar.';}finally{save.disabled=false;}});
  dialog.showModal();
 }
 function saasPlanEdit(record){
  if(!admin||member?.role!=='admin'||!session)return;
  const activeSession=session;
  dialog.replaceChildren();
  const title=el('h2','',record?'Editar rascunho':'Novo rascunho de plano');title.id='dialog-title';dialog.setAttribute('aria-labelledby',title.id);
  const form=el('form'),name=el('input'),price=el('input'),desc=el('textarea'),state=el('select');
  name.required=true;name.maxLength=80;name.value=record?.name||'';
  price.type='number';price.required=true;price.min='0';price.max='999999.99';price.step='0.01';price.value=record?String(record.monthly_price):'';
  desc.maxLength=1200;desc.value=record?.description||'';
  for(const [value,label] of [['false','Rascunho'],['true','Arquivado']]){const option=el('option','',label);option.value=value;state.append(option);}state.value=String(record?.archived||false);
  const field=(label,input)=>add(el('label','field'),el('span','',label),input);
  const err=el('p','notice error');err.setAttribute('role','alert');
  const save=el('button','btn primary','Salvar rascunho');save.type='submit';
  const cancel=button('Cancelar',()=>dialog.close());
  add(form,field('Nome do plano',name),field('Preço mensal (R$)',price),field('Descrição e limites previstos',desc),field('Situação',state),err,add(el('div','form-footer'),cancel,save));
  add(dialog,title,el('p','muted','Somente planejamento interno. Não há publicação, cobrança ou liberação de acessos.'),form);
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(saving||session!==activeSession)return;
   const amount=Number(price.value);
   if(!name.value.trim()||name.value.trim().length>80||price.value===''||!Number.isFinite(amount)||amount<0||amount>999999.99||Math.abs(amount*100-Math.round(amount*100))>0.0001||desc.value.length>1200){err.textContent='Confira o nome, preço e descrição.';return;}
   save.disabled=true;cancel.disabled=true;saving=true;err.textContent='';
   try{
    const payload={name:name.value.trim(),monthly_price:amount,description:desc.value.trim(),archived:state.value==='true'};
    const result=await req('/rest/v1/sg_saas_plan_drafts'+(record?'?product=eq.connect&id=eq.'+encodeURIComponent(record.id):''),{method:record?'PATCH':'POST',body:record?payload:{product:'connect',...payload},prefer:'return=representation'});
    if(!Array.isArray(result)||result.length!==1)throw new Error('O rascunho não foi salvo. Atualize a página e tente novamente.');
    if(session===activeSession){dialog.close();if(view==='Connect rascunhos')render('Rascunho salvo. Nenhuma cobrança foi gerada.');}
   }catch(e){if(session===activeSession)err.textContent=e.message;}finally{saving=false;save.disabled=false;cancel.disabled=false;}
  });
  dialog.showModal();name.focus();
 }
 function alertRequest(action, payload={}){
  return req('/functions/v1/admin-alerts',{method:'POST',body:{action,...payload}});
 }
 function standalone(){return hasBrowser&&(navigator.standalone===true||window.matchMedia?.('(display-mode: standalone)').matches);}
 function vapidBytes(key){
  const raw=atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4));
  return Uint8Array.from(raw,x=>x.charCodeAt(0));
 }
 function alertsView(){
  if(!admin||member?.role!=='admin'||!session)return;
  const generation=++alertsRender,activeSession=session;
  const target=view,auth=authGeneration,owner=userId;
  const current=()=>generation===alertsRender&&authGeneration===auth&&userId===owner&&!!session&&view===target;
  const install=button(standalone()?'Aplicativo instalado':'Instalar no celular',async()=>{
   if(installPrompt){const prompt=installPrompt;installPrompt=null;await prompt.prompt();if(current())render();return;}
   instructions.textContent='Android: menu do Chrome → Instalar aplicativo ou Adicionar à tela inicial. iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Depois abra o ícone e entre na sua conta.';
  },true);
  install.disabled=!!standalone();
  const instructions=el('p','alert-hint','Abra o painel pelo ícone da SoftGestão, como qualquer outro aplicativo.');
  const hero=add(el('section','box alert-hero'),el('p','tag','SEU PAINEL NO CELULAR'),el('h2','','SoftGestão Admin'),el('p','','Acompanhe o negócio e receba notificações mesmo com o painel fechado.'),install,instructions);
  const controls=el('div','alert-controls'),deviceStatus=el('p','notice','Verificando disponibilidade de notificações…');deviceStatus.setAttribute('role','status');
  const device=box('Notificações neste aparelho',el('p','muted','Compras confirmadas e problemas operacionais. A tela bloqueada mostra apenas o tipo do alerta; abra o painel para ver detalhes.'),deviceStatus,controls);
  const history=el('div','list'),historyStatus=el('p','notice','Carregando alertas…');historyStatus.setAttribute('role','status');
  if(target==='Notificações')main.append(hero,device);else main.append(box('Central de alertas',historyStatus,history),button('Configurar notificações',()=>change('Notificações')));
  (async()=>{
   try{
    const registration=target==='Notificações'&&pwaRegistration?await pwaRegistration:null;
    const supported=!!(registration?.pushManager&&typeof Notification!=='undefined');
    const subscription=supported?await registration.pushManager.getSubscription():null;
    const data=await alertRequest('status',subscription?{endpoint:subscription.endpoint}:{});
    if(!current())return;
    if(!Array.isArray(data.alerts))throw new Error('Resposta inválida.');
    historyStatus.textContent=data.alerts.length?'':'Nenhum alerta registrado.';
    const unread=data.alerts.filter(x=>!x.read).length;
    if(unread)history.append(el('p','alert-unread',unread+' alerta(s) não lido(s) entre os registros recentes.'));
    const readHistory=el('div','list'),more=el('div','list');let visibleUnread=0;
    const ordered=[...data.alerts].sort((a,b)=>Number(a.read)-Number(b.read)||Number(b.kind==='incident')-Number(a.kind==='incident'));
    for(const a of ordered){
     const item=add(el('article','item alert-item '+(a.kind==='incident'?'incident ':'')+(a.read?'read':'')),add(el('div'),el('span','tag',a.kind==='purchase'?'Compra confirmada':'Problema operacional'),el('span','tag',a.read?'Lido':'Novo'),el('h3','',a.title),el('p','',a.detail),el('p','muted',a.source+' · '+new Date(a.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))));
     if(!a.read)item.append(button('Marcar como lido',async()=>{try{await alertRequest('read',{id:a.id});if(current())render();}catch(e){if(current())historyStatus.textContent=e.message;}}));
     (a.read?readHistory:visibleUnread++<6?history:more).append(item);
    }
    if(more.children.length)history.append(fold('Outros alertas novos ('+more.children.length+')',more));
    if(readHistory.children.length)history.append(fold('Histórico de alertas lidos ('+readHistory.children.length+')',readHistory));
    if(target==='Alertas')return;
    if(!supported){deviceStatus.textContent='Este navegador não disponibiliza notificações neste modo. No iPhone, instale o painel na tela inicial antes de ativar.';return;}
    if(!data.configured){deviceStatus.textContent='O envio de notificações ainda aguarda configuração no servidor. A central de alertas funciona independentemente.';return;}
    const enabled=!!subscription&&!!data.device_registered&&Notification.permission==='granted';
    deviceStatus.textContent=enabled?'Notificações ativadas neste aparelho.':Notification.permission==='denied'?'Permissão bloqueada. Autorize as notificações nas configurações do navegador ou do sistema.':'Notificações ainda não ativadas neste aparelho.';
    const actions=el('div','row');controls.append(actions);
    if(!enabled){
     const enable=button('Ativar notificações',async()=>{
      if(!current())return;enable.disabled=true;let created=null;
      try{
       const permission=await Notification.requestPermission();
       if(permission!=='granted'){deviceStatus.textContent='A permissão não foi concedida.';return;}
       if(!current())return;
       const existing=await registration.pushManager.getSubscription();
       const sub=existing||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vapidBytes(data.public_key)});
       if(!existing)created=sub;
       if(!current()){if(created)await created.unsubscribe();return;}
       await alertRequest('subscribe',{subscription:sub.toJSON()});if(current())render();
      }catch(e){if(created)await created.unsubscribe().catch(()=>{});if(current())deviceStatus.textContent='Não foi possível ativar: '+e.message;}finally{enable.disabled=false;}
     },true);
     enable.disabled=Notification.permission==='denied';actions.append(enable);
    }
    if(data.device_registered&&subscription){
     actions.append(button('Desativar neste aparelho',async()=>{try{await alertRequest('unsubscribe',{endpoint:subscription.endpoint});await subscription.unsubscribe();if(current())render();}catch(e){if(current())deviceStatus.textContent=e.message;}}));
     if(enabled){
      const testPush=button('Enviar notificação de teste',async()=>{
       if(testPush.disabled)return;testPush.disabled=true;testPush.textContent='Enviando teste…';
       try{const result=await alertRequest('test',{endpoint:subscription.endpoint});if(current())deviceStatus.textContent=result?.accepted?'Teste aceito pelo serviço de notificações. Confira a central de notificações do celular.':'O teste não foi confirmado pelo serviço.';}catch(e){if(current())deviceStatus.textContent=e.message;}finally{testPush.disabled=false;testPush.textContent='Enviar notificação de teste';}
      },true);actions.append(testPush);
     }
    }
    controls.append(el('p','alert-hint','Ative apenas em aparelhos pessoais. Os avisos continuam após fechar ou sair do painel; use Desativar neste aparelho para interrompê-los.'));
   }catch{if(current()){deviceStatus.textContent='O serviço protegido de notificações ainda não está disponível. Nenhuma ativação foi realizada.';historyStatus.textContent='A central de alertas aguarda integração com o servidor. Nenhum dado fictício é exibido.';}}
  })();
 }
 function show(text,error=false){notice.textContent=text;notice.className='notice'+(error?' error':'');}
 function edit(kind,record=null){
  if(!admin&&kind!=='tickets')return;
  if(admin&&['projects','finance','tickets','contracts','recurring'].includes(kind)&&!clientOptions().length&&!record){show('Cadastre um cliente ativo primeiro.',true);change('Clientes');show('Cadastre um cliente ativo primeiro.');return;}
  dialog.replaceChildren();const heading=el('h2','',record?'Editar registro':'Novo registro');heading.id='dialog-title';dialog.setAttribute('aria-labelledby',heading.id);
  const form=el('form'),grid=el('div','form-grid'),error=el('p','notice error');error.setAttribute('role','alert');
  const fields=(!admin?cfgFields.tickets.filter(f=>['title','message'].includes(f[0])):cfgFields[kind]);const controls={};
  for(const [name,label,type,required,options] of fields){
   const input=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(input.tagName==='INPUT')input.type=type;
   input.required=!!required;input.name=name; if(type==='select'){for(const opt of options()){const pair=Array.isArray(opt)?opt:[opt,opt];const o=el('option','',pair[1]);o.value=pair[0];input.append(o);}if(record&&name==='client_id'&&!clientOptions().some(x=>x[0]===record.client_id)){const o=el('option','',clientName(record.client_id)+' (inativo)');o.value=record.client_id;input.append(o);}}
   if(type==='number'){input.min='0';input.step=name==='amount'?'0.01':'1';input.max=name==='progress'?'100':name==='billing_day'?'31':'9999999999.99';input.value=name==='billing_day'?'1':'0';if(name==='billing_day')input.min='1';}
   if(type==='text')input.maxLength=160;if(type==='textarea')input.maxLength=3000;
   if(record&&record[name]!==null&&record[name]!==undefined)input.value=String(record[name]);
   if(!record&&name==='active')input.value='true';controls[name]=input;grid.append(add(el('label','field'+(type==='textarea'?' wide':'')),el('span','',label),input));
  }
  const cancel=button('Cancelar',()=>dialog.close());const save=el('button','btn primary','Salvar');save.type='submit';
  add(form,grid,error,add(el('div','form-footer'),cancel,save));add(dialog,heading,form);
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(saving)return;saving=true;save.disabled=true;cancel.disabled=true;save.textContent='Salvando…';error.textContent='';
   const payload={};for(const [name,control] of Object.entries(controls)){payload[name]=control.value.trim()||null;if(control.type==='number')payload[name]=Number(control.value);if(name==='active')payload[name]=control.value==='true';}
   if(!admin)payload.client_id=member.client_id;
   if(kind==='projects')payload.updated_at=new Date().toISOString();
   try{const saved=await req('/rest/v1/'+tables[kind]+(record?'?id=eq.'+encodeURIComponent(record.id):''),{method:record?'PATCH':'POST',body:payload,prefer:kind==='clients'&&!record?'return=representation':'return=minimal'});dialog.close();try{await reload();if(kind==='clients'&&!record){view='Clientes';render('Cliente cadastrado. Agora você pode liberar o acesso.');if(saved?.[0]?.email)manageAccess(saved[0]);}else render('Registro salvo com sucesso.');}catch{show('Registro salvo. Atualize os dados para visualizá-lo.',true);}}
   catch(e){error.textContent=e.message;}finally{saving=false;save.disabled=false;cancel.disabled=false;save.textContent='Salvar';}
  });dialog.showModal();
 }
 // Gestão comercial e financeira: ações explícitas, sem envio de mensagens ou processamento bancário.
 function kanban(){
  const q=el('input','search');q.type='search';q.placeholder='Buscar oportunidade';q.setAttribute('aria-label','Buscar oportunidade');
  const board=el('div','kanban');const redraw=()=>{board.replaceChildren();for(const status of statuses.leads){
   const leads=data.leads.filter(x=>x.status===status&&[x.name,x.contact,x.service].join(' ').toLowerCase().includes(q.value.toLowerCase()));
   const col=add(el('section','kanban-col'),add(el('div','kanban-head'),el('h2','',status),el('span','tag',String(leads.length))));
   for(const x of leads){const selection=el('select');selection.setAttribute('aria-label','Etapa de '+x.name);
    for(const st of statuses.leads){const opt=el('option','',st);opt.value=st;selection.append(opt);}selection.value=x.status;
    const move=button('Mover',async()=>{if(selection.value===x.status)return;move.disabled=true;try{await req('/rest/v1/sg_leads?id=eq.'+x.id,{method:'PATCH',body:{status:selection.value},prefer:'return=minimal'});await reload();render('Oportunidade atualizada.');}catch(e){show(e.message,true);}finally{move.disabled=false;}});
    col.append(add(el('article','kanban-card'),el('h3','',x.name),info('Serviço',x.service),info('Próximo passo',x.next_step),info('Retorno',date(x.due_date)),selection,add(el('div','row'),move,button('Editar',()=>edit('leads',x)))));}
   if(!leads.length)col.append(el('p','empty','Sem oportunidades'));
   board.append(col);
  }};
  q.addEventListener('input',redraw);redraw();main.append(box('Funil de vendas',add(el('div','row'),button('+ Nova oportunidade',()=>edit('leads'),true),q),el('p','muted','Selecione a próxima etapa e clique em Mover.'),board));
 }
 function proposalPDF(x){
  // Apenas dados da proposta selecionada. Imprimir/Salvar como PDF não envia nada.
  document.getElementById('proposal-print')?.remove();
  const sheet=el('section','proposal-print');sheet.id='proposal-print';
  const heading=add(el('header','print-header'),logo(),add(el('div'),el('h2','','SoftGestão'),el('p','','Sistemas e automações sob medida')));
  add(sheet,heading,el('p','print-kicker','PROPOSTA COMERCIAL • '+x.id.slice(0,8).toUpperCase()),el('h1','',x.title),info('Preparada para',x.name),info('Emissão',date(x.created_at)),info('Validade',date(x.due_date)));
  for(const [title,value] of [['Escopo e entregas',x.scope],['Fora do escopo',x.exclusions],['Investimento total',money(x.amount)],['Condições de pagamento',x.payment_terms]]){
    if(value)add(sheet,el('h2','',title),el('p','print-text',value));
  }
  add(sheet,el('p','print-footer','SoftGestão • www.softgestao.com.br • comercial.softgestao@gmail.com • (11) 97727-8197'));
  document.body.append(sheet);window.addEventListener('afterprint',()=>sheet.remove(),{once:true});window.print();
 }
 async function generateCharge(x){
  if(!confirm('Gerar cobrança de '+money(x.amount)+' com vencimento em '+date(x.due_date)+'? Nenhum pagamento será processado.'))return;
  if(saving)return;saving=true;try{await req('/rest/v1/rpc/sg_generate_monthly_charge',{method:'POST',body:{p_recurring_id:x.id,p_due:x.due_date}});await reload();render('Cobrança registrada e próximo vencimento atualizado.');}catch(e){show(e.message,true);}finally{saving=false;}
 }
 const sum=rows=>rows.reduce((n,x)=>n+Number(x.amount||0),0);
 function financialMetrics(){
  const income=sum(data.finance.filter(x=>x.status==='Pago')),expense=sum(data.expenses.filter(x=>x.status==='Pago'));
  return add(el('div','cards'),metric('Recebido',money(income),'Registros pagos'),metric('Despesas pagas',money(expense),'Registros pagos'),metric('Saldo registrado',money(income-expense),'Recebido menos despesas pagas'),metric('A receber',money(sum(data.finance.filter(x=>x.status==='A receber'))),'Cobranças pendentes'));
 }
 function financeView(){
  main.append(financialMetrics(),categoryTools('Outras ferramentas financeiras',[['Mensalidades','Mensalidades'],['Relatórios','Relatórios']]),box('Vendas dos produtos',el('p','muted','Compras reais e valores confirmados do Connect.'),button('Consultar vendas do Connect',()=>change('Connect comercial'),true)),box('Receitas e cobranças de serviços',button('+ Nova cobrança',()=>edit('finance'),true),list(data.finance,'Nenhuma cobrança registrada.',x=>item('finance',x))),fold('Despesas',button('+ Nova despesa',()=>edit('expenses'),true),list(data.expenses,'Nenhuma despesa cadastrada.',x=>item('expenses',x))) );
 }
 function valueChart(title,rows){const b=box(title),max=Math.max(1,...rows.map(x=>x[1]));for(const [label,value] of rows){const bar=el('progress');bar.value=value;bar.max=max;bar.setAttribute('aria-label',label+': '+money(value));b.append(add(el('div','value-chart'),el('span','',label),bar,el('strong','',money(value))));}return b;}
 function reportsView(){
  const month=el('input');month.type='month';month.value=day().slice(0,7);month.setAttribute('aria-label','Mês dos vencimentos');
  const report=el('div');const draw=()=>{const m=month.value;const f=data.finance.filter(x=>x.due_date.startsWith(m)),e=data.expenses.filter(x=>x.due_date.startsWith(m));report.replaceChildren(add(el('div','cards'),metric('Receitas pagas',money(sum(f.filter(x=>x.status==='Pago'))),'Por vencimento no mês'),metric('Despesas pagas',money(sum(e.filter(x=>x.status==='Pago'))),'Por vencimento no mês'),metric('A receber',money(sum(f.filter(x=>x.status==='A receber'))),'Por vencimento no mês'),metric('A pagar',money(sum(e.filter(x=>x.status==='A pagar'))),'Por vencimento no mês')),valueChart('Comparativo financeiro por vencimento',[['Recebidas',sum(f.filter(x=>x.status==='Pago'))],['A receber',sum(f.filter(x=>x.status==='A receber'))],['Despesas pagas',sum(e.filter(x=>x.status==='Pago'))],['A pagar',sum(e.filter(x=>x.status==='A pagar'))]]));};
  month.addEventListener('change',draw);draw();main.append(box('Período do relatório',month,el('p','muted','Relatório gerencial por vencimento; não substitui extrato bancário ou contabilidade.'),report),chart('Funil comercial',statuses.leads.map(s=>[s,data.leads.filter(x=>x.status===s).length])),chart('Propostas',statuses.proposals.map(s=>[s,data.proposals.filter(x=>x.status===s).length])),chart('Projetos',statuses.projects.map(s=>[s,data.projects.filter(x=>x.status===s).length])));
 }
 function agendaEntries(){
  const entries=[];for(const [kind,label] of [['tasks','Agenda'],['projects','Projeto'],['finance','Cobrança'],['expenses','Despesa'],['leads','Retorno'],['contracts','Contrato'],['proposals','Proposta'],['recurring','Mensalidade']]){
    for(const x of data[kind]||[]){if(x.due_date&&!['Concluído','Concluída','Pago','Cancelado','Encerrado','Recusada','Aceita','Ganho','Perdido','Expirada'].includes(x.status)&&x.active!==false)entries.push({kind,label,x,day:x.due_date});}
  }return entries.sort((a,b)=>a.day.localeCompare(b.day)||(a.x.due_time||'').localeCompare(b.x.due_time||''));
 }
 function calendarView(){
  const picker=el('input');picker.type='month';picker.value=day().slice(0,7);picker.setAttribute('aria-label','Mês da agenda');const panel=el('div');const draw=()=>{
   const m=picker.value;if(!m)return;const [y,mo]=m.split('-').map(Number);const calendar=el('div','calendar');for(const wd of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])calendar.append(el('strong','weekday',wd));
   for(let i=0;i<new Date(y,mo-1,1).getDay();i++)calendar.append(el('div','calendar-spacer'));
   const events=agendaEntries().filter(a=>a.day.startsWith(m));for(let d=1;d<=new Date(y,mo,0).getDate();d++){const dt=m+'-'+String(d).padStart(2,'0');const list=events.filter(e=>e.day===dt);const cell=add(el('div','calendar-day'+(dt===day()?' current':'')),el('strong','',String(d)));for(const e of list){const event=button(e.label+': '+(e.x.title||e.x.name),()=>edit(e.kind,e.x));event.setAttribute('aria-label',e.label+': '+(e.x.title||e.x.name));cell.append(event);}calendar.append(cell);}
   panel.replaceChildren(calendar,el('p','muted calendar-mobile-hint','Os pontos dourados indicam dias com compromissos. Abra os detalhes na lista abaixo.'),box('Compromissos do mês',list(events,'Nenhum compromisso registrado.',e=>add(el('article','item'),add(el('div'),el('h3','',e.x.title||e.x.name),info('Data',date(e.day)),info('Tipo',e.label)),button('Abrir',()=>edit(e.kind,e.x))))));
  };picker.addEventListener('change',draw);draw();main.append(box('Calendário',add(el('div','row'),button('+ Compromisso',()=>edit('tasks'),true),picker),panel));
 }
 function pendingView(){
  const today=day(),limit=new Date(Date.now()+7*86400000).toISOString().slice(0,10);const due=agendaEntries().filter(a=>a.day<=limit);
  main.append(box('Problemas do Connect',add(el('div','row'),button('Chamados de suporte',()=>change('Connect suporte')),button('Diagnóstico',()=>change('Connect diagnóstico')),button('Alertas',()=>change('Alertas')))),box('Vencidos ou para os próximos 7 dias',list(due,'Tudo em dia!',e=>add(el('article','item'),add(el('div'),el('h3','',e.x.title||e.x.name),info('Data',date(e.day)),el('span','tag '+(e.day<today?'bad':'warn'),e.day<today?'Vencido':e.label)),button('Resolver',()=>edit(e.kind,e.x))))),box('Chamados aguardando',list(data.tickets.filter(x=>x.status!=='Resolvido'),'Nenhum chamado.',x=>item('tickets',x))),box('Acessos pendentes',list(data.clients.filter(x=>x.active&&accessReady&&accessMap.get(x.id)?.must_change_password),'Sem primeiros acessos pendentes.',x=>item('clients',x))));
 }
 function previewClient(client){
  dialog.replaceChildren();const title=el('h2','','Prévia de '+client.name);title.id='preview-title';dialog.setAttribute('aria-labelledby',title.id);
  add(dialog,title,el('p','muted','Visualização administrativa somente leitura. Não entra na conta do cliente nem altera permissões.'),box('Projetos',list(data.projects.filter(x=>x.client_id===client.id),'Nenhum projeto.',x=>add(el('article','item'),add(el('div'),el('h3','',x.title),info('Situação',x.status),info('Progresso',x.progress+'%'),info('Prazo',date(x.due_date)),info('Próximo passo',x.next_step))))),box('Pagamentos',list(data.finance.filter(x=>x.client_id===client.id),'Nenhuma cobrança.',x=>add(el('article','item'),add(el('div'),el('h3','',x.title),info('Valor',money(x.amount)),info('Vencimento',date(x.due_date)),info('Situação',x.status))))),box('Suporte',list(data.tickets.filter(x=>x.client_id===client.id),'Nenhum chamado.',x=>add(el('article','item'),add(el('div'),el('h3','',x.title),info('Situação',x.status),info('Resposta',x.response))))),button('Fechar',()=>dialog.close(),true));dialog.showModal();
 }
 const docBucket='sg-private-documents';
 const allowedFiles=new Set(['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
 const filePath=(cid,name)=>[cid,name].map(encodeURIComponent).join('/');
 async function storageFetch(path,options={}){
  if(!session?.access_token)throw Error('Entre novamente.');if(admin)await ensureFresh();const headers={apikey:cfg.publicKey,Authorization:'Bearer '+session.access_token,...options.headers};
  const r=await fetch(cfg.url+'/storage/v1/'+path,{...options,headers,cache:'no-store',credentials:'omit'});if(!r.ok)throw Error('Não foi possível acessar o arquivo. Confira a permissão e o limite de tamanho.');return r;
 }
 function documentsView(){
  const selector=el('select');selector.setAttribute('aria-label','Cliente dos documentos');const area=el('div'),status=el('p','notice');status.setAttribute('role','status');
  const clients=admin?data.clients.filter(c=>c.active):data.clients;
  if(!clients.length){main.append(box('Documentos',el('p','empty','Nenhum cliente ativo.')));return;}
  for(const c of clients){const o=el('option','',c.name);o.value=c.id;selector.append(o);}
  const file=el('input');file.type='file';file.accept='.pdf,.png,.jpg,.jpeg,.docx,.xlsx';file.setAttribute('aria-label','Selecionar documento');
  let loadVersion=0;const draw=async()=>{const version=++loadVersion,cid=selector.value;area.replaceChildren(el('p','muted','Carregando documentos…'));try{
   let files=[];for(let offset=0;;offset+=100){const r=await storageFetch('object/list/'+docBucket,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix:cid,limit:100,offset,sortBy:{column:'created_at',order:'desc'}})});const rows=await r.json();files.push(...rows);if(rows.length<100)break;}if(version!==loadVersion)return;
   area.replaceChildren(list(files.filter(f=>f.id&&f.name),'Ainda não há documentos.',f=>{
    const display=f.name.split('--').slice(1).join('--')||f.name;const download=button('Baixar',async()=>{download.disabled=true;try{const r=await storageFetch('object/authenticated/'+docBucket+'/'+filePath(cid,f.name));const blob=await r.blob();const href=URL.createObjectURL(blob),a=el('a');a.href=href;a.download=display;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),1000);}catch(e){status.textContent=e.message;}finally{download.disabled=false;}});
    return add(el('article','item'),add(el('div'),el('h3','',display),info('Enviado',date(f.created_at))),download);
   }));
  }catch(e){if(version===loadVersion)area.replaceChildren(el('p','notice error',e.message));}};
  const upload=button('Enviar documento',async()=>{const f=file.files?.[0],cid=selector.value;if(!f||!allowedFiles.has(f.type)||f.size>6291456||f.size===0){status.textContent='Selecione PDF, JPG, PNG, DOCX ou XLSX de até 6 MB.';return;}
   upload.disabled=true;selector.disabled=true;status.textContent='Enviando arquivo…';try{
    const name=crypto.randomUUID()+'--'+f.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9._-]/g,'-').slice(-120);
    await storageFetch('object/'+docBucket+'/'+filePath(cid,name),{method:'POST',body:f,headers:{'Content-Type':f.type,'x-upsert':'false'}});
    file.value='';status.textContent='Documento enviado com segurança.';await draw();
   }catch(e){status.textContent=e.message;}finally{upload.disabled=false;selector.disabled=false;}
  },true);
  selector.addEventListener('change',draw);main.append(box('Arquivos privados',...(admin?[add(el('label','field'),el('span','','Cliente'),selector)]:[]),el('p','muted','PDF, DOCX, XLSX, JPG ou PNG até 6 MB por arquivo. Somente o cliente vinculado e a administração podem acessar.'),add(el('div','row'),file,upload),status,area));draw();
 }
 async function accessRequest(action,fields={}){return req('/functions/v1/client-access',{method:'POST',body:{action,...fields}});}
 function manageAccess(client){
  if(!admin)return;
  dialog.replaceChildren();const title=el('h2','','Acesso de '+client.name);title.id='access-title';dialog.setAttribute('aria-labelledby',title.id);
  const a=accessMap.get(client.id), msg=el('p','notice');msg.setAttribute('role','status');const actions=el('div','row');
  add(dialog,title,info('E-mail',client.email),el('p','muted','O cliente usa www.softgestao.com.br/cliente/. A senha inicial é exibida uma única vez; ele deverá criar outra ao entrar.'),msg,actions);
  const close=button('Fechar',()=>dialog.close());dialog.append(close);
  if(!accessReady){msg.textContent='Não foi possível consultar o acesso. Atualize os dados antes de tentar.';}
  else if(!client.email){msg.textContent='Cadastre o e-mail do cliente antes de liberar o acesso.';actions.append(button('Editar cadastro',()=>{dialog.close();edit('clients',client);},true));}
  else if(client.active){
   const create=button(a?'Redefinir senha':'Liberar acesso',async()=>{
    if(a&&!confirm('Gerar uma nova senha inicial? A senha anterior deixará de funcionar.'))return;
    create.disabled=true;close.disabled=true;saving=true;msg.textContent='Preparando acesso…';
    try{const result=await accessRequest(a?'reset':'create',{client_id:client.id});
     accessMap.set(client.id,{client_id:client.id,must_change_password:true});actions.replaceChildren();
     const credential=el('textarea');credential.readOnly=true;credential.rows=5;credential.setAttribute('aria-label','Dados iniciais de acesso');credential.value='Portal SoftGestão: https://www.softgestao.com.br/cliente/\nE-mail: '+result.email+'\nSenha inicial: '+result.password+'\nAo entrar, defina uma nova senha.';
     msg.textContent='Acesso liberado! Copie e entregue os dados ao cliente por um canal seguro. A senha não será exibida novamente.';
     const copy=button('Copiar dados',async()=>{try{await navigator.clipboard.writeText(credential.value);copy.textContent='Copiado!';}catch{credential.focus();credential.select();}},true);
     add(actions,credential,copy);dialog.addEventListener('close',()=>{credential.value='';actions.replaceChildren();result.password='';if(session&&main)render('Acesso do cliente atualizado.');},{once:true});
    }catch(e){msg.textContent=e.message;}finally{create.disabled=false;close.disabled=false;saving=false;}
   },true);actions.append(create);
  }
  if(accessReady){actions.append(button(client.active?'Bloquear cliente':'Reativar cliente',async()=>{
    if(!confirm(client.active?'Bloquear o acesso deste cliente aos dados?':'Reativar o acesso deste cliente?'))return;
    try{await req('/rest/v1/sg_clients?id=eq.'+encodeURIComponent(client.id),{method:'PATCH',body:{active:!client.active},prefer:'return=minimal'});dialog.close();await reload();render(client.active?'Cliente bloqueado.':'Cliente reativado.');}catch(e){msg.textContent=e.message;}
   }));}
  dialog.showModal();
 }
 function passwordChange(first){
  const panel=el('main','login');panel.id='main';const err=el('p','notice');err.setAttribute('role','alert');const form=el('form');
  const password=el('input');password.type='password';password.required=true;password.minLength=12;password.maxLength=72;password.autocomplete='new-password';
  const again=el('input');again.type='password';again.required=true;again.autocomplete='new-password';const save=el('button','btn primary','Salvar nova senha');save.type='submit';
  add(panel,logo(),el('div','tag','SEGURANÇA DA CONTA'),el('h1','',first?'Crie sua senha pessoal':'Alterar senha'),el('p','muted','Pelo menos 12 caracteres, com letras maiúsculas e minúsculas, número e símbolo.'),err,add(form,add(el('label','field'),el('span','','Nova senha'),password),add(el('label','field'),el('span','','Confirme a nova senha'),again),save),button('Sair',logout));
  app.replaceChildren(panel);
  form.addEventListener('submit',async e=>{e.preventDefault();if(password.value!==again.value){err.textContent='As senhas não coincidem.';return;}save.disabled=true;try{await accessRequest('change-password',{password:password.value});password.value='';again.value='';await logout();login('Senha atualizada. Entre novamente com sua nova senha.');}catch(e){err.textContent=e.message;}finally{save.disabled=false;}});
 }
 if(admin&&valid&&loadRefresh())restoreSession();else login();
})();

