const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/connect-commercial/index.ts','utf8'),{mode:'transform'});
const id='00000000-0000-4000-8000-000000000001';
const company='00000000-0000-4000-8000-000000000002';
const valid={catalog:['essential','professional','business'].map(id=>({id,name:id,priceCents:null,contacts:500,campaigns:10,automations:10,deals:10,seats:3,secret:'private'})),companies:[{id:company,name:'Empresa',createdAt:'2026-12-05T00:00:00Z',status:'development',plan_id:null,starts_at:null,ends_at:null,private:'private'}]};
function setup(opts={}){
 let handler;const calls=[];
 const env={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-server-key',SG_CONNECT_COMMERCIAL_SECRET:opts.unconfigured?'':'synthetic-commercial-secret-32-char',SG_CONNECT_SITE_ACCESS_TOKEN:'synthetic-access-token'};
 vm.runInNewContext(source,{Deno:{env:{get:k=>env[k]},serve:h=>handler=h},Response,Request,URL,AbortSignal,Date,TextEncoder,fetch:async(raw,options)=>{
  const u=new URL(raw);calls.push({u,options});
  if(u.pathname==='/auth/v1/user')return Response.json({id},{status:opts.expired?401:200});
  if(u.pathname.endsWith('sg_members'))return Response.json([{role:opts.role||'admin'}]);
  return Response.json(options.method==='POST'?{ok:true}:opts.bad?{catalog:[],companies:[]}:valid);
 }});
 const req=(body,headers={Authorization:'Bearer synthetic-admin-jwt-valid',Origin:'https://www.softgestao.com.br','Content-Type':'application/json'})=>handler(new Request('https://test.invalid',{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})}));
 return {calls,req};
}
test('authenticated admin only; missing key blocks reads and writes',async()=>{
 const a=setup();assert.equal((await a.req(null,{})).status,401);assert.equal(a.calls.length,0);
 const client=setup({role:'client'});assert.equal((await client.req({action:'grant_manual'})).status,403);assert.equal(client.calls.length,2);
 const none=setup({unconfigured:true});assert.equal((await none.req()).status,503);assert.equal(none.calls.length,2);
 const expired=setup({expired:true});assert.equal((await expired.req()).status,401);assert.equal(expired.calls.length,1);
});
test('reads use separate credential and return only commercial fields',async()=>{
 const a=setup(),r=await a.req();assert.equal(r.status,200);assert.doesNotMatch(JSON.stringify(await r.json()),/private/);
 assert.equal(a.calls[2].u.pathname,'/api/admin/commercial');assert.equal(a.calls[2].options.headers['X-SG-Connect-Commercial-Secret'],'synthetic-commercial-secret-32-char');
 assert.equal((await setup({bad:true}).req()).status,503);
});
test('admin mutation is scoped, actor derived from verified token, bad origin rejected',async()=>{
 const a=setup();const res=await a.req({action:'grant_manual',companyId:company,planId:'essential',days:30,actor:'spoof',secret:'injection'});assert.equal(res.status,200);
 const sent=JSON.parse(a.calls[2].options.body);assert.equal(sent.actor,id);assert.equal(sent.companyId,company);assert.equal(sent.secret,undefined);
 assert.equal((await a.req({action:'pay'})).status,400);
 assert.equal((await a.req({action:'cancel',companyId:company},{Authorization:'Bearer synthetic-admin-jwt-valid','Content-Type':'application/json'})).status,403);
 assert.equal((await a.req({action:'cancel',companyId:company},{Authorization:'Bearer synthetic-admin-jwt-valid',Origin:'https://evil.invalid','Content-Type':'application/json'})).status,403);
});
