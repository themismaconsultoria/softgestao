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
 let expiryTimer;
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
  if(!r.ok)throw new Error(r.status===401?'Sessão expirada ou credenciais inválidas.':r.status===403?'Você não tem permissão para esta ação.':'Não foi possível concluir. Confira os campos ou tente novamente.');
  return r.status===204?null:r.json();
 }
 async function connect(email,password){
  session=await req('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  const user=await req('/auth/v1/user');
  const rows=await req('/rest/v1/sg_members?select=role,client_id&user_id=eq.'+encodeURIComponent(user.id));
  member=rows[0];
  if(!member||member.role!==(admin?'admin':'client'))throw new Error('Acesso não autorizado para esta área.');
  await reload();
  if(!admin&&!data.clients.length)throw new Error('Seu acesso está desativado. Entre em contato com a SoftGestão.');
  view='Hoje'; shell(); render(); clearTimeout(expiryTimer); expiryTimer=setTimeout(()=>{logout();},Math.max(1000,Math.min(3600000,(session.expires_in||3600)*1000-3000)));
 }
 async function reload(){
  const keys=admin?Object.keys(tables):['clients','projects','finance','tickets'];
  const pairs=await Promise.all(keys.map(async k=>{
   let all=[];for(let offset=0;;offset+=500){const arr=await req('/rest/v1/'+tables[k]+'?select=*&order=created_at.desc,id.asc&limit=500&offset='+offset); all=all.concat(arr);if(arr.length<500)break;}return [k,all];
  }));data=Object.fromEntries(pairs);
 }
 async function logout(){clearTimeout(expiryTimer);const token=session?.access_token;session=null;member=null;data={};if(dialog?.open)dialog.close();login();if(token)try{await req('/auth/v1/logout',{method:'POST',token});}catch{}}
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
  add(side,add(el('div','brand'),logo(),add(el('div','','SoftGestão'),el('small','',admin?'Administração':'Área do cliente'))),nav,add(el('div','side-bottom'),button('Sair',logout),el('p','muted','Sessão protegida')));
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
  if(kind==='clients')add(detail,info('E-mail',x.email),info('WhatsApp',x.phone),el('span','tag',x.active?'Ativo':'Inativo'));
  if(kind==='projects'){if(admin)detail.append(info('Cliente',clientName(x.client_id)));const p=el('progress');p.max=100;p.value=x.progress;p.setAttribute('aria-label','Progresso: '+x.progress+'%');add(detail,el('span','tag',x.status),add(el('div','progress-label'),el('p','','Progresso'),el('strong','',x.progress+'%')),p,info('Próximo passo',x.next_step),info('Prazo',date(x.due_date)),info('Última atualização',date(x.updated_at)));}
  if(kind==='finance')add(detail,admin?info('Cliente',clientName(x.client_id)):el('p','','Cobrança'),el('strong','',money(x.amount)),info('Vencimento',date(x.due_date)),el('span','tag',x.status==='A receber'&&x.due_date<day()?'Vencido':x.status));
  if(kind==='tickets')add(detail,admin?info('Cliente',clientName(x.client_id)):el('p','','Chamado'),el('span','tag',x.status),info('Mensagem',x.message),info('Resposta',x.response));
  if(kind==='tasks')add(detail,info('Data',date(x.due_date)),el('span','tag',x.priority+' · '+x.status));
  if(kind==='leads')add(detail,info('Contato',x.contact),info('Serviço',x.service),info('Próxima ação',x.next_step),info('Data',date(x.due_date)),el('span','tag',x.status));
  const card=add(el('article','item'),detail);
  if(admin)card.append(button(kind==='projects'?'Atualizar':'Editar',()=>edit(kind,x)));
  return card;
 }
 function today(){
  if(!admin){
   const my=data.clients[0];return [box('Olá, '+my.name+'!',el('p','muted','Aqui está o que acontece com seu projeto.'),add(el('div','row'),button('Ver meus projetos',()=>change('Meus projetos'),true),button('Solicitar suporte',()=>edit('tickets')))),box('Projetos',list(data.projects,'Ainda não há projetos cadastrados.',x=>item('projects',x))),box('Pagamentos',list(data.finance.filter(x=>x.status==='A receber'),'Nenhum pagamento pendente.',x=>item('finance',x)))];
  }
  const pending=data.tasks.filter(x=>x.status==='Pendente'),open=data.tickets.filter(x=>x.status!=='Resolvido'),receivables=data.finance.filter(x=>x.status==='A receber'),overdue=receivables.filter(x=>x.due_date<day());
  const cards=add(el('div','cards'),metric('Clientes ativos',data.clients.filter(x=>x.active).length,'Carteira atual'),metric('Projetos em andamento',data.projects.filter(x=>x.status==='Em andamento').length,'Acompanhe o progresso'),metric('A receber',money(receivables.reduce((s,x)=>s+Number(x.amount),0)),overdue.length+' cobrança(s) vencida(s)'),metric('Suporte em aberto',open.length,'Solicitações a responder'));
  const urgent=pending.filter(x=>x.priority==='Alta'||(x.due_date&&x.due_date<=day())).sort((a,b)=>(a.due_date||'9999').localeCompare(b.due_date||'9999'));
  return [box('Ações rápidas',add(el('div','row'),button('+ Cliente',()=>edit('clients'),true),button('+ Projeto',()=>edit('projects')),button('+ Cobrança',()=>edit('finance')),button('+ Tarefa',()=>edit('tasks')))),cards,add(el('div','grid'),chart('Situação dos projetos',statuses.projects.map(s=>[s,data.projects.filter(x=>x.status===s).length])),chart('Funil comercial',statuses.leads.map(s=>[s,data.leads.filter(x=>x.status===s).length]))),add(el('div','grid'),chart('Cobranças por situação',statuses.finance.map(s=>[s,data.finance.filter(x=>x.status===s).length])),box('Próximos contatos',list(data.leads.filter(x=>!['Ganho','Perdido'].includes(x.status)&&x.due_date&&x.due_date<=day()),'Nenhum contato pendente para hoje.',x=>item('leads',x)))),box('Prioridades de hoje',list(urgent,'Nenhuma tarefa urgente ou vencida.',x=>item('tasks',x)),list(overdue,'Nenhuma cobrança vencida.',x=>item('finance',x)),list(open,'Nenhum chamado aguardando.',x=>item('tickets',x)))];
 }
 const pages={'Clientes':['clients','Novo cliente','Cadastro e contatos em um só lugar.'],'Projetos':['projects','Novo projeto','Atualize uma vez e o cliente vê o andamento.'],'Comercial':['leads','Novo contato','Leads, propostas e próximas ações.'],'Financeiro':['finance','Nova cobrança','Acompanhe valores e vencimentos, sem duplicar trabalho.'],'Suporte':['tickets','Novo chamado','Solicitações e respostas.'],'Agenda':['tasks','Nova tarefa','Organize os próximos passos.'],'Meus projetos':['projects',null,'Veja os prazos e próximos passos.'],'Pagamentos':['finance',null,'Consulte suas cobranças e pagamentos.']};
 function change(v){view=v;render();main.focus();}
 function render(msg=''){
  main.replaceChildren();Array.from(nav.children).forEach(b=>{if(b.textContent===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const row=el('header','top');add(row,add(el('div'),el('p','tag',admin?'GESTÃO SOFTGESTÃO':'SEU ATENDIMENTO'),el('h1','',view==='Hoje'?(admin?'Visão geral de hoje':'Visão geral'):view),el('p','muted',view==='Hoje'?(admin?'Tudo o que importa, em um só lugar.':'Informações atualizadas pela equipe.'):pages[view][2])),button('Atualizar dados',async()=>{try{await reload();render('Dados atualizados.');}catch(e){show(e.message,true);}}));
  notice=el('p','notice',msg);notice.setAttribute('role','status');add(main,row,notice);
  if(view==='Hoje'){main.append(...today());return;}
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
   try{await req('/rest/v1/'+tables[kind]+(record?'?id=eq.'+encodeURIComponent(record.id):''),{method:record?'PATCH':'POST',body:payload,prefer:'return=minimal'});dialog.close();try{await reload();render('Registro salvo com sucesso.');}catch{show('Registro salvo. Atualize os dados para visualizá-lo.',true);}}
   catch(e){error.textContent=e.message;}finally{saving=false;save.disabled=false;cancel.disabled=false;save.textContent='Salvar';}
  });dialog.showModal();
 }
 login();
})();
