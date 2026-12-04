const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Node{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.textContent='';this.value='';this.attrs={};this.handlers={};this.className='';}
 append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children}setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k]}addEventListener(e,h){this.handlers[e]=h}focus(){}showModal(){this.open=true}close(){this.open=false}
}
const all=(n,fn)=>[...(fn(n)?[n]:[]),...n.children.flatMap(c=>all(c,fn))];
const code=fs.readFileSync('portal/app.js','utf8');
const sampleClient={id:'00000000-0000-4000-8000-000000000101',name:'Cliente teste',active:true};
async function create(area){
 const app=new Node('div'),body=new Node('body');body.dataset={area};body.append(app);
 const ctx={window:{SOFTGESTAO_CONFIG:{url:'https://sample.supabase.co',publicKey:'sb_publishable_example'}},document:{getElementById:()=>app,createElement:t=>new Node(t),body}, Intl,Date,Map,Set,Response,fetch:async(url,opts)=>{
 const path=new URL(url).pathname;if(path==='/auth/v1/token')return Response.json({access_token:'synthetic',expires_in:3600});
 if(path==='/auth/v1/user')return Response.json({id:'user'});
 if(path.endsWith('sg_members'))return Response.json([{role:area==='admin'?'admin':'client',client_id:sampleClient.id,must_change_password:false}]);
 if(path.endsWith('sg_clients'))return Response.json([sampleClient]);
 if(path.endsWith('client-access'))return Response.json({access:[]});
 if(path.includes('/storage/'))return Response.json([]);
 return Response.json([]);
 },setTimeout:()=>1,clearTimeout:()=>{},confirm:()=>true,crypto,URL};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const form=all(app,n=>n.tagName==='FORM')[0];await form.handlers.submit({preventDefault(){}});
 return {app,navigate(name){const target=all(app,n=>n.tagName==='BUTTON'&&n.textContent===name)[0];assert.ok(target,name);target.onclick();}};
}
test('admin navega por todos os módulos sem dados fictícios',async()=>{const a=await create('admin');for(const page of ['Clientes','Comercial','Propostas','Contratos','Projetos','Financeiro','Mensalidades','Agenda','Documentos','Suporte','Relatórios','Pendências','Hoje']){a.navigate(page);assert.ok(all(a.app,n=>n.tagName==='H1').length>0);}});
test('cliente não vê módulos internos, acessa documentos',async()=>{const a=await create('cliente');for(const no of ['Comercial','Propostas','Contratos','Financeiro','Mensalidades','Relatórios','Pendências'])assert.equal(all(a.app,n=>n.tagName==='BUTTON'&&n.textContent===no).length,0);for(const page of ['Meus projetos','Pagamentos','Documentos','Suporte','Hoje'])a.navigate(page);});
test('migração protege tabela, armazenamento e cobrança recorrente',()=>{const sql=fs.readFileSync('supabase/migrations/20261204_management.sql','utf8');assert.match(sql,/enable row level security/);assert.match(sql,/security invoker/);assert.match(sql,/r.due_date<>p_due/);assert.match(sql,/create unique index sg_recurring_charge_period/);assert.match(sql,/storage.foldername\(name\)/);assert.match(sql,/sg-private-documents',false,6291456/);assert.match(sql,/revoke all on function public.sg_generate_monthly_charge/);});
