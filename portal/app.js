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
 let session=null,member=null, data={},view='Hoje', main, nav, notice, dialog, saving=false;
 let expiryTimer, accessMap=new Map(), accessReady=false;
 const tables={clients:'sg_clients',projects:'sg_projects',finance:'sg_finance',tickets:'sg_tickets',tasks:'sg_tasks',leads:'sg_leads'};
 const sections=admin?['Hoje','Clientes','Projetos','Comercial','Financeiro','Suporte','Agenda']:['Hoje','Meus projetos','Pagamentos','Suporte'];
 const clientName=id=>data.clients?.find(x=>x.id===id)?.name||'Cliente';
 const clientOptions=()=>data.clients.filter(x=>x.active).map(x=>[x.id,x.name]);
 const statuses={projects:['Planejado','Em andamento','Aguardando cliente','Concluído'],finance:['A receber','Pago','Cancelado'],tickets:['Aberto','Em atendimento','Resolvido'],tasks:['Pendente','Concluída'],leads:['Novo','Em negociação','Proposta enviada','Ganho','Perdido']};
 const cfgFields={
 clients:[['name','Nome do cliente','text',true],['email','E-mail','email'],['phone','WhatsApp','tel'],['active','Ativo','select',true,()=>[['true','Sim'],['false','Não']]]],
 projects:[['client_id','Cliente','select',true,clientOptions],['title','Nome do projeto','text',true],['status','Situação','select',true,()=>statuses.projects],['progress','Progresso (%)','number',true],['due_date','Prazo','date'],['next_step','Próximo passo (visível ao cliente)','textarea']],
 finance:[['client_id','Cliente','select',true,clientOptions],['title','Descrição da cobrança','text',true],['amount','Valor (R$)','number',true],['due_date','Vencimento','date',true],['status','Situação','select',true,()=>statuses.finance]],
 tickets:[['client_id','Cliente','select',true,clientOptions],['title','Assunto','text',true],['message','Mensagem','textarea',true],['status','Situação','select',true,()=>statuses.tickets],['response','Resposta ao cliente','textarea']],
 tasks:[['title','O que precisa fazer?','text',true],['due_date','Data','date'],['priority','Prioridade','select',true,()=>['Normal','Alta']],['status','Situação','select',true,()=>statuses.tasks]],
 leads:[['name','Nome do contato','text',true],['contact','Contato','text'],['service','Serviço de interesse','text'],['status','Etapa','select',true,()=>statuses.leads],['due_date','Data do próximo contato','date'],['next_step','Próxima ação','textarea']]
 };
 async function req(path,{method='GET',body,token,prefer}={}) {
  const headers={apikey:cfg.publicKey,Accept:'application/json'};
  if(token||session?.access_token)headers.Authorization='Bearer '+(token||session.access_token);
  if(body!==undefined)headers['Content-Type']='application/json';if(prefer)headers.Prefer=prefer;
  const r=await fetch(cfg.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit'});
  if(!r.ok&&path.startsWith('/functions/v1/')){const err=await r.json().catch(()=>null);throw new Error(err?.error||'Não foi possível gerenciar o acesso agora.');}
  if(!r.ok)throw new Error(r.status===401?'Sessão expirada ou credenciais inválidas.':r.status===403?'Você não tem permissão para esta ação.':'Não foi possível concluir. Confira os campos ou tente novamente.');
  const result=await r.text();return result?JSON.parse(result):null;
 }
 async function connect(email,password){
  session=await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  const user=await req('/auth/v1/user');
  const rows=await req('/rest/v1/sg_members?select=role,client_id,must_change_password&user_id=eq.'+encodeURIComponent(user.id));
  member=rows[0];
  if(!member||member.role!==(admin?'admin':'client'))throw new Error('Acesso não autorizado para esta área.');
  if(!admin&&member.must_change_password){clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>logout(),Math.max(1000,(session.expires_in||3600)*1000-3000));passwordChange(true);return;}
  await reload();
  if(!admin&&!data.clients.length)throw new Error('Seu acesso está desativado. Entre em contato com a SoftGestão.');
  view='Hoje'; shell(); render(); clearTimeout(expiryTimer); expiryTimer=setTimeout(()=>{logout();},Math.max(1000,Math.min(3600000,(session.expires_in||3600)*1000-3000)));
 }
 async function reload(){
  const keys=admin?Object.keys(tables):['clients','projects','finance','tickets'];
  const pairs=await Promise.all(keys.map(async k=>{
   let all=[];for(let offset=0;;offset+=500){const arr=await req('/rest/v1/'+tables[k]+'?select=*&order=created_at.desc,id.asc&limit=500&offset='+offset); all=all.concat(arr);if(arr.length<500)break;}return [k,all];
  }));data=Object.fromEntries(pairs);
  if(admin){try{const result=await accessRequest('status');accessMap=new Map(result.access.map(x=>[x.client_id,x]));accessReady=true;}catch{accessReady=false;accessMap=new Map();}}
 }
 async function logout(){clearTimeout(expiryTimer);const token=session?.access_token;session=null;member=null;data={};accessMap=new Map();accessReady=false;if(dialog?.open)dialog.close();login();if(token)try{await req('/auth/v1/logout',{method:'POST',token});}catch{}}
 function login(message=''){
  app.replaceChildren();const m=el('main','login');m.id='main';
  add(m,logo(),el('div','tag',admin?'ACESSO ADMINISTRATIVO':'ÁREA DO CLIENTE'),el('h1','',admin?'Sua empresa, em ordem.':'Acompanhe seu projeto.'),el('p','muted',admin?'Entre para organizar clientes, prazos e recebimentos.':'Veja o andamento, os pagamentos e fale com a SoftGestão.'));
  const alert=el('p','notice'+(message?' error':''),message);alert.setAttribute('role','status');m.append(alert);
  if(!valid){alert.textContent='A área está sendo preparada. O acesso ficará disponível após a configuração do banco de dados e dos usuários autorizados.';}
  else {
   const form=el('form');const email=el('input');email.type='email';email.required=true;email.autocomplete='username';const pw=el('input');pw.type='password';pw.required=true;pw.autocomplete='current-password';
   const go=el('button','btn primary','Entrar');go.type='submit';
   add(form,add(el('label','field'),el('span','','E-mail'),email),add(el('label','field'),el('span','','Senha'),pw),go);
   form.addEventListener('submit',async e=>{e.preventDefault();go.disabled=true;go.textContent='Entrando…';alert.textContent='';try{await connect(email.value,pw.value);}catch(err){session=null;member=null;data={};alert.textContent=err.message;alert.className='notice error';}finally{pw.value='';go.disabled=false;go.textContent='Entrar';}});
   m.append(form);
  }
  add(m,el('p','muted','Precisa de um acesso? Fale com a SoftGestão pelo site.'),link('Voltar ao site','/'));app.append(m);
 }
 function shell(){
  app.replaceChildren();
  const layout=el('div','layout'),side=el('aside');nav=el('nav');nav.setAttribute('aria-label','Menu principal');
  add(side,add(el('div','brand'),logo(),add(el('div','','SoftGestão'),el('small','',admin?'Administração':'Área do cliente'))),nav,add(el('div','side-bottom'),...(!admin?[button('Alterar senha',()=>passwordChange(false))]:[]),button('Sair',logout),el('p','muted','Sessão protegida')));
  main=el('main','workspace');main.id='main';main.tabIndex=-1;
  dialog=el('dialog');dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});add(layout,side,main);add(app,layout,dialog);
  for(const s of sections){const b=el('button','',s);b.type='button';b.onclick=()=>{view=s;render();main.focus();};nav.append(b);}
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
  if(kind==='tasks')add(detail,info('Data',date(x.due_date)),el('span','tag',x.priority+' · '+x.status));
  if(kind==='leads')add(detail,info('Contato',x.contact),info('Serviço',x.service),info('Próxima ação',x.next_step),info('Data',date(x.due_date)),el('span','tag',x.status));
  const card=add(el('article','item'),detail);
  if(admin)card.append(add(el('div','row'),...(kind==='clients'?[button('Gerenciar acesso',()=>manageAccess(x),true)]:[]),button(kind==='projects'?'Atualizar':'Editar',()=>edit(kind,x))));
  return card;
 }
 function today(){
  if(!admin){
   const my=data.clients[0];return [box('Olá, '+my.name+'!',el('p','muted','Aqui está o que acontece com seu projeto.'),add(el('div','row'),button('Ver meus projetos',()=>change('Meus projetos'),true),button('Solicitar suporte',()=>edit('tickets')))),box('Projetos',list(data.projects,'Ainda não há projetos cadastrados.',x=>item('projects',x))),box('Pagamentos',list(data.finance.filter(x=>x.status==='A receber'),'Nenhum pagamento pendente.',x=>item('finance',x)))];
  }
  const pending=data.tasks.filter(x=>x.status==='Pendente'),open=data.tickets.filter(x=>x.status!=='Resolvido'),receivables=data.finance.filter(x=>x.status==='A receber'),overdue=receivables.filter(x=>x.due_date<day());
  const cards=add(el('div','cards'),metric('Clientes ativos',data.clients.filter(x=>x.active).length,'Carteira atual'),metric('Projetos em andamento',data.projects.filter(x=>x.status==='Em andamento').length,'Acompanhe o progresso'),metric('A receber',money(receivables.reduce((s,x)=>s+Number(x.amount),0)),overdue.length+' cobrança(s) vencida(s)'),metric('Suporte em aberto',open.length,'Solicitações a responder'));
  const urgent=pending.filter(x=>x.priority==='Alta'||(x.due_date&&x.due_date<=day())).sort((a,b)=>(a.due_date||'9999').localeCompare(b.due_date||'9999'));
  return [add(el('section','welcome'),add(el('div'),el('p','tag','CENTRAL DE COMANDO'),el('h2','','Sua empresa, em ordem.'),el('p','muted','Comece pelas ações rápidas. Suas prioridades, clientes e valores em uma única tela.')),button('Gerenciar acessos',()=>change('Clientes'),true)),box('Ações rápidas',add(el('div','row'),button('+ Cliente',()=>edit('clients'),true),button('+ Projeto',()=>edit('projects')),button('+ Cobrança',()=>edit('finance')),button('+ Tarefa',()=>edit('tasks')))),cards,...(accessReady?[chart('Acessos dos clientes',[['Sem acesso',data.clients.filter(x=>x.active&&!accessMap.has(x.id)).length],['Primeiro acesso pendente',data.clients.filter(x=>x.active&&accessMap.get(x.id)?.must_change_password).length],['Liberados',data.clients.filter(x=>x.active&&accessMap.has(x.id)&&!accessMap.get(x.id).must_change_password).length],['Bloqueados',data.clients.filter(x=>!x.active).length]])]:[]),add(el('div','grid'),chart('Situação dos projetos',statuses.projects.map(s=>[s,data.projects.filter(x=>x.status===s).length])),chart('Funil comercial',statuses.leads.map(s=>[s,data.leads.filter(x=>x.status===s).length]))),add(el('div','grid'),chart('Cobranças por situação',statuses.finance.map(s=>[s,data.finance.filter(x=>x.status===s).length])),box('Próximos contatos',list(data.leads.filter(x=>!['Ganho','Perdido'].includes(x.status)&&x.due_date&&x.due_date<=day()),'Nenhum contato pendente para hoje.',x=>item('leads',x)))),box('Prioridades de hoje',list(urgent,'Nenhuma tarefa urgente ou vencida.',x=>item('tasks',x)),list(overdue,'Nenhuma cobrança vencida.',x=>item('finance',x)),list(open,'Nenhum chamado aguardando.',x=>item('tickets',x)))];
 }
 const pages={'Clientes':['clients','Novo cliente','Cadastro e contatos em um só lugar.'],'Projetos':['projects','Novo projeto','Atualize uma vez e o cliente vê o andamento.'],'Comercial':['leads','Novo contato','Leads, propostas e próximas ações.'],'Financeiro':['finance','Nova cobrança','Acompanhe valores e vencimentos, sem duplicar trabalho.'],'Suporte':['tickets','Novo chamado','Solicitações e respostas.'],'Agenda':['tasks','Nova tarefa','Organize os próximos passos.'],'Meus projetos':['projects',null,'Veja os prazos e próximos passos.'],'Pagamentos':['finance',null,'Consulte suas cobranças e pagamentos.']};
 function change(v){view=v;render();main.focus();}
 function render(msg=''){
  main.replaceChildren();Array.from(nav.children).forEach(b=>{if(b.textContent===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const row=el('header','top');add(row,add(el('div'),el('p','tag',admin?'GESTÃO SOFTGESTÃO':'SEU ATENDIMENTO'),el('h1','',view==='Hoje'?(admin?'Visão geral de hoje':'Visão geral'):view),el('p','muted',view==='Hoje'?(admin?'Tudo o que importa, em um só lugar.':'Informações atualizadas pela equipe.'):pages[view][2])),button('Atualizar dados',async()=>{try{await reload();render('Dados atualizados.');}catch(e){show(e.message,true);}}));
  notice=el('p','notice',msg);notice.setAttribute('role','status');add(main,row,notice);
  if(view==='Hoje'){main.append(...today());return;}
  if(admin&&view==='Clientes')main.append(box('Como liberar o painel do cliente',el('p','muted','1. Cadastre nome e e-mail. 2. Clique em Gerenciar acesso e gere a senha inicial. 3. Envie os dados diretamente ao cliente. Ele definirá a própria senha ao entrar.')));
  const [kind,label]=pages[view];const header=el('div','row');if(label&&(admin||kind==='tickets'))header.append(button('+ '+label,()=>edit(kind),true));
  const search=el('input','search');search.type='search';search.placeholder='Buscar por nome ou assunto';search.setAttribute('aria-label','Buscar registros');const results=el('div');const draw=()=>{const q=search.value.toLocaleLowerCase('pt-BR');results.replaceChildren(list(data[kind].filter(x=>[x.name,x.title,x.status,admin&&x.client_id?clientName(x.client_id):''].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(q)),'Nenhum registro encontrado.',x=>item(kind,x)));};search.addEventListener('input',draw);draw();main.append(box('Registros',header,search,results));
 }
 function show(text,error=false){notice.textContent=text;notice.className='notice'+(error?' error':'');}
 function edit(kind,record=null){
  if(!admin&&kind!=='tickets')return;
  if(admin&&['projects','finance','tickets'].includes(kind)&&!clientOptions().length&&!record){show('Cadastre um cliente ativo primeiro.',true);change('Clientes');show('Cadastre um cliente ativo primeiro.');return;}
  dialog.replaceChildren();const heading=el('h2','',record?'Editar registro':'Novo registro');heading.id='dialog-title';dialog.setAttribute('aria-labelledby',heading.id);
  const form=el('form'),grid=el('div','form-grid'),error=el('p','notice error');error.setAttribute('role','alert');
  const fields=(!admin?cfgFields.tickets.filter(f=>['title','message'].includes(f[0])):cfgFields[kind]);const controls={};
  for(const [name,label,type,required,options] of fields){
   const input=el(type==='select'?'select':type==='textarea'?'textarea':'input');if(input.tagName==='INPUT')input.type=type;
   input.required=!!required;input.name=name; if(type==='select'){for(const opt of options()){const pair=Array.isArray(opt)?opt:[opt,opt];const o=el('option','',pair[1]);o.value=pair[0];input.append(o);}if(record&&name==='client_id'&&!clientOptions().some(x=>x[0]===record.client_id)){const o=el('option','',clientName(record.client_id)+' (inativo)');o.value=record.client_id;input.append(o);}}
   if(type==='number'){input.min='0';input.step=name==='amount'?'0.01':'1';input.max=name==='progress'?'100':'9999999999.99';input.value='0';}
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
 login();
})();
