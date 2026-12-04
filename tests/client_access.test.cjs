const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), {stripTypeScriptTypes}=require('node:module');
const file=fs.readFileSync('supabase/functions/client-access/index.ts','utf8');
const uid='00000000-0000-4000-8000-000000000101', cid='00000000-0000-4000-8000-000000000201';
function setup(role){
 let handle;const calls=[];
 vm.runInNewContext(stripTypeScriptTypes(file,{mode:'transform'}),{Deno:{env:{get:k=>k==='SUPABASE_URL'?'https://fake.invalid':'server-only'},serve:fn=>handle=fn},Response,Request,crypto,Uint8Array,atob,fetch:async(url,opts)=>{
 calls.push({url,opts});let body;
 if(url.endsWith('/auth/v1/user'))body={id:uid};
 else if(url.includes('user_id=eq.'))body=[{role,client_id:cid}];
 else if(url.includes('select=id,email,active'))body=[{id:cid,email:'client@example.invalid',active:true}];
 else if(url.includes('select=user_id'))body=[];
 else if(url.endsWith('/auth/v1/admin/users'))body={id:uid};
 else if(url.includes('select=client_id'))body=[];
 else body=[{}];
 return Response.json(body);
 }});
 return {calls,invoke:(body,authorization='Bearer valid')=>handle(new Request('https://fake.invalid',{method:'POST',headers:authorization?{authorization}:{},body:JSON.stringify(body)}))};
}
test('sem sessão não toca na API administrativa',async()=>{const s=setup('admin');assert.equal((await s.invoke({action:'status'},'')).status,401);assert.equal(s.calls.length,0);});
test('cliente não pode criar contas',async()=>{const s=setup('client');assert.equal((await s.invoke({action:'create',client_id:cid})).status,403);assert.equal(s.calls.length,2);});
test('admin cria credencial temporária e vincula exatamente ao cliente',async()=>{const s=setup('admin');const response=await s.invoke({action:'create',client_id:cid});assert.equal(response.status,200);const r=await response.json();assert.equal(r.email,'client@example.invalid');assert.match(r.password,/^Sg![a-f0-9]{48}9a$/);const link=s.calls.find(c=>c.url.endsWith('/sg_members'));assert.deepEqual(JSON.parse(link.opts.body),{user_id:uid,role:'client',client_id:cid,must_change_password:true});});
