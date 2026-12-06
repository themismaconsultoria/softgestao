const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const src=stripTypeScriptTypes(fs.readFileSync('supabase/functions/connect-overview/index.ts','utf8'),{mode:'transform'});
const sample={version:1,product:'connect',environment:'private-development',workspace_count:3,workspaces_updated_7d:1,last_sync_at:'2026-12-05T00:00:00Z',generated_at:'2026-12-06T00:00:00Z',subscriptions:null,confirmed_revenue:null,real_messages:null};
function setup(opts={}){
 let handler;const calls=[];
 const env={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-server-key',SG_CONNECT_OVERVIEW_SECRET:opts.unconfigured?'':'synthetic-overview-secret-32-char',SG_CONNECT_SITE_ACCESS_TOKEN:'synthetic-access-token'};
 vm.runInNewContext(src,{Deno:{env:{get:k=>env[k]},serve:h=>handler=h},Response,Request,URL,AbortSignal,Date,fetch:async(raw,options)=>{
  const u=new URL(raw);calls.push({u,options});
  if(u.pathname==='/auth/v1/user')return Response.json({id:'00000000-0000-4000-8000-000000000001'},{status:opts.expired?401:200});
  if(u.pathname.endsWith('sg_members'))return Response.json([{role:opts.role||'admin'}]);
  return Response.json(opts.bad?{...sample,workspace_count:-1}:{...sample,unwanted:'private-data'});
 }});
 return {calls,req:(headers={Authorization:'Bearer synthetic-admin-jwt-valid',Origin:'https://www.softgestao.com.br'},method='GET')=>handler(new Request('https://test.invalid',{method,headers}))};
}
test('sem autenticação, cliente, origem externa e mutações não chegam ao Connect',async()=>{
 const a=setup();assert.equal((await a.req({})).status,401);assert.equal(a.calls.length,0);
 assert.equal((await a.req({Origin:'https://evil.invalid'})).status,403);
 assert.equal((await a.req(undefined,'POST')).status,405);
 const c=setup({role:'client'});assert.equal((await c.req()).status,403);assert.equal(c.calls.length,2);
 const e=setup({expired:true});assert.equal((await e.req()).status,401);assert.equal(e.calls.length,1);
});
test('admin autorizado consulta URL fixa e só devolve campos agregados',async()=>{
 const a=setup(),r=await a.req();assert.equal(r.status,200);assert.deepEqual(await r.json(),sample);
 const call=a.calls[2];assert.equal(call.u.href,'https://softgestao-connect.ivoryfluke9.chatgpt.site/api/admin/overview');
 assert.equal(call.options.headers['OAI-Sites-Authorization'],'Bearer synthetic-access-token');assert.ok(!call.options.headers.Authorization);
});
test('segredos ausentes ou resposta inválida não geram indicadores falsos',async()=>{
 const a=setup({unconfigured:true});assert.equal((await a.req()).status,503);assert.equal(a.calls.length,2);
 assert.equal((await setup({bad:true}).req()).status,503);
});
