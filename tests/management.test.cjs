const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.textContent='';this.value='';this.attrs={};this.handlers={};this.className='';}
 append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children}setAttribute(k,v){this.attrs[k]=v}getAttribute(k){return this.attrs[k]??null}removeAttribute(k){delete this.attrs[k]}addEventListener(e,h){this.handlers[e]=h}focus(){}showModal(){this.open=true}close(){this.open=false}
}
const all=(n,fn)=>[...(fn(n)?[n]:[]),...n.children.flatMap(c=>all(c,fn))];
const code=fs.readFileSync('portal/app.js','utf8');
const sampleClient={id:'00000000-0000-4000-8000-000000000101',name:'Cliente teste',active:true};
async function create(area, options={}){
 const requests=[];
 const app=new Node('div'),body=new Node('body');body.dataset={area};body.append(app);
 const ctx={window:{SOFTGESTAO_CONFIG:{url:'https://sample.supabase.co',publicKey:'sb_publishable_example'}},document:{getElementById:()=>app,createElement:t=>new Node(t),body}, Intl,Date,Map,Set,Response,fetch:async(url,opts)=>{
 const path=new URL(url).pathname;requests.push({path,opts});if(path.endsWith('sg_saas_plan_drafts')){if(options.unavailable)return new Response('',{status:404});if(opts.method==='POST'||opts.method==='PATCH')return Response.json([{id:'draft',...JSON.parse(opts.body)}]);return Response.json(options.plans||[]);}if(path==='/auth/v1/token')return Response.json({access_token:'synthetic',expires_in:3600});
 if(path==='/auth/v1/user')return Response.json({id:'user'});
 if(path.endsWith('sg_members'))return Response.json([{role:area==='admin'?'admin':'client',client_id:sampleClient.id,must_change_password:false}]);
 if(path.endsWith('sg_clients'))return Response.json([sampleClient]);
 if(path.endsWith('client-access'))return Response.json({access:[]});
 if(path.includes('/storage/'))return Response.json([]);
 return Response.json([]);
 },setTimeout:()=>1,clearTimeout:()=>{},confirm:()=>true,crypto,URL};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const form=all(app,n=>n.tagName==='FORM')[0];await form.handlers.submit({preventDefault(){}});
 return {app,requests,navigate(name){const target=all(app,n=>n.tagName==='BUTTON'&&n.textContent===name)[0];assert.ok(target,name);target.onclick();}};
}
test('admin navega por todos os módulos sem dados fictícios',async()=>{const a=await create('admin');for(const page of ['Alertas','Clientes','Comercial','Propostas','Contratos','Projetos','Financeiro','Mensalidades','Agenda','Documentos','Suporte','Relatórios','Pendências','Produtos SaaS','Hoje']){a.navigate(page);assert.ok(all(a.app,n=>n.tagName==='H1').length>0);}});
test('cliente não vê módulos internos, acessa documentos',async()=>{const a=await create('cliente');for(const no of ['Comercial','Propostas','Contratos','Financeiro','Mensalidades','Relatórios','Pendências','Produtos SaaS','Alertas'])assert.equal(all(a.app,n=>n.tagName==='BUTTON'&&n.textContent===no).length,0);for(const page of ['Meus projetos','Pagamentos','Documentos','Suporte','Hoje'])a.navigate(page);});
test('migração protege tabela, armazenamento e cobrança recorrente',()=>{const sql=fs.readFileSync('supabase/migrations/20261204_management.sql','utf8');assert.match(sql,/enable row level security/);assert.match(sql,/security invoker/);assert.match(sql,/r.due_date<>p_due/);assert.match(sql,/create unique index sg_recurring_charge_period/);assert.match(sql,/storage.foldername\(name\)/);assert.match(sql,/sg-private-documents',false,6291456/);assert.match(sql,/revoke all on function public.sg_generate_monthly_charge/);});

const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('SaaS mostra link independente, estados honestos e rascunhos persistentes',async()=>{
 const p=await create('admin',{plans:[{id:'draft',name:'Plano de teste',monthly_price:99,description:'Limite em avaliação',archived:false}]});
 p.navigate('Produtos SaaS');await tick();
 assert.ok(all(p.app,n=>n.tagName==='A'&&n.href==='https://softgestao-connect.ivoryfluke9.chatgpt.site/').length);
 assert.ok(all(p.app,n=>n.textContent==='Plano de teste').length);
 assert.ok(all(p.app,n=>n.textContent==='A integrar').length);
 const createDraft=all(p.app,n=>n.textContent==='+ Novo rascunho')[0];createDraft.handlers.click();
 const form=all(p.app,n=>n.tagName==='FORM')[0],inputs=all(form,n=>n.tagName==='INPUT');
 inputs[0].value='Novo plano';inputs[1].value='49.90';await form.handlers.submit({preventDefault(){}});await tick();
 const post=p.requests.find(x=>x.path.endsWith('sg_saas_plan_drafts')&&x.opts.method==='POST');
 assert.ok(post);assert.deepEqual(JSON.parse(post.opts.body),{product:'connect',name:'Novo plano',monthly_price:49.9,description:'',archived:false});
 assert.ok(all(p.app,n=>n.textContent==='Rascunho salvo. Nenhuma cobrança foi gerada.').length);
});
test('SaaS indisponível não inventa dados nem impede outros módulos',async()=>{
 const p=await create('admin',{unavailable:true});p.navigate('Produtos SaaS');await tick();
 assert.ok(all(p.app,n=>n.textContent.includes('catálogo protegido ainda não está disponível')).length);
 assert.equal(all(p.app,n=>n.textContent==='+ Novo rascunho').length,0);
 p.navigate('Clientes');assert.ok(all(p.app,n=>n.tagName==='H1'&&n.textContent==='Clientes').length);
});
test('migração do catálogo só permite administração, sem delete ou dados pessoais',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261206_saas_catalog.sql','utf8');
 assert.match(sql,/enable row level security/);assert.match(sql,/revoke all.*from public, anon, authenticated/);
 assert.equal((sql.match(/m.role='admin'/g)||[]).length,4);
 assert.match(sql,/grant update \(name,monthly_price,description,archived\)/);
 assert.doesNotMatch(sql,/grant[^;]*delete/i);assert.doesNotMatch(sql,/client_id|phone|email/i);
});

test('cliente não solicita nem visualiza o catálogo comercial',async()=>{
 const p=await create('cliente');assert.equal(p.requests.filter(x=>x.path.endsWith('sg_saas_plan_drafts')).length,0);
});
test('admin edita e arquiva rascunho sem enviar ação de cobrança',async()=>{
 const p=await create('admin',{plans:[{id:'draft',name:'Plano',monthly_price:99,description:'',archived:false}]});
 p.navigate('Produtos SaaS');await tick();all(p.app,n=>n.textContent==='Editar rascunho')[0].handlers.click();
 const form=all(p.app,n=>n.tagName==='FORM')[0];all(form,n=>n.tagName==='SELECT')[0].value='true';
 await form.handlers.submit({preventDefault(){}});await tick();
 const patch=p.requests.find(x=>x.path.endsWith('sg_saas_plan_drafts')&&x.opts.method==='PATCH');
 assert.ok(patch);assert.equal(JSON.parse(patch.opts.body).archived,true);
});

test('alertas exclusivos do admin e indisponibilidade não exibe métricas falsas',async()=>{
 const a=await create('admin');a.navigate('Alertas');await tick();
 assert.ok(all(a.app,n=>n.textContent==='Instalar no celular').length);
 assert.ok(all(a.app,n=>n.textContent.includes('aguarda integração')).length);
 const c=await create('cliente');assert.ok(!all(c.app,n=>n.textContent==='Alertas').length);
 assert.ok(!c.requests.some(x=>x.path.endsWith('admin-alerts')));
});

test('menu móvel administrativo abre, fecha, mantém todos os módulos e não aparece no cliente',async()=>{
 const a=await create('admin');
 const toggle=all(a.app,n=>n.className==='btn mobile-menu')[0];
 assert.equal(toggle.attrs['aria-expanded'],'false');
 assert.equal(toggle.attrs['aria-controls'],'admin-navigation admin-session');
 toggle.handlers.click();assert.equal(toggle.attrs['aria-expanded'],'true');
 const nav=all(a.app,n=>n.id==='admin-navigation')[0];assert.equal(nav.children.length,15);
 a.navigate('Alertas');assert.equal(toggle.attrs['aria-expanded'],'false');
 assert.ok(nav.children.find(n=>n.textContent==='Alertas').attrs['aria-current']==='page');
 toggle.handlers.click();all(a.app,n=>n.tagName==='ASIDE')[0].handlers.keydown({key:'Escape'});
 assert.equal(toggle.attrs['aria-expanded'],'false');
 assert.ok(all(a.app,n=>n.textContent==='Sair').length);
 const client=await create('cliente');assert.equal(all(client.app,n=>n.className==='btn mobile-menu').length,0);
});
