const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module'),{createHmac,webcrypto}=require('node:crypto');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/connect-payment-webhook/index.ts','utf8'),{mode:'transform'});
const secret='synthetic-provider-signature-secret';
function setup(opts={}){
 let handler;const calls=[];
 const env={SG_CONNECT_MP_WEBHOOK_SECRET:opts.disabled?'':secret,SG_CONNECT_PAYMENT_BRIDGE_SECRET:'synthetic-payment-bridge-secret-long',SG_CONNECT_SITE_ACCESS_TOKEN:'synthetic-site-token',SG_ALERT_EVENT_SECRET:'synthetic-alert-event-secret-32-long',SUPABASE_URL:'https://test.supabase.co'};
 vm.runInNewContext(source,{Deno:{env:{get:k=>env[k]},serve:h=>handler=h},Response,Request,URL,AbortSignal,Date,TextEncoder,crypto:webcrypto,Uint8Array,fetch:async(raw,options)=>{
  const u=new URL(raw);calls.push({u,options});
  if(u.pathname.endsWith('payment-reconcile'))return opts.fail?Response.json({error:'unavailable'},{status:503}):Response.json({ok:true,events:opts.sandbox?[]:[{event_key:'connect:111:approved',kind:'purchase',title:'Nova compra',detail:'Pagamento confirmado.'}]});
  return Response.json({id:'alert'},{status:opts.alertFail?503:202});
 }});
 const send=(patch={})=>{
  const id=patch.id||'111',requestId='request-1',ts=String(Date.now()),mac=createHmac('sha256',secret).update('id:'+id+';request-id:'+requestId+';ts:'+ts+';').digest('hex');
  const headers={'content-type':'application/json','x-request-id':requestId,'x-signature':'ts='+ts+',v1='+mac,...patch.headers};
  return handler(new Request('https://test.supabase.co/functions/v1/connect-payment-webhook?data.id='+id+'&type=payment',{method:'POST',headers,body:JSON.stringify(patch.body||{type:'payment',data:{id}})}));
 };
 return {send,calls};
}
test('disabled and invalid signature never reach private backend',async()=>{
 const d=setup({disabled:true});assert.equal((await d.send()).status,503);assert.equal(d.calls.length,0);
 const a=setup();assert.equal((await a.send({headers:{'x-signature':'ts=1234567890,v1='+'a'.repeat(64)}})).status,401);assert.equal(a.calls.length,0);
 assert.equal((await a.send({body:{type:'payment',data:{id:'999'}}})).status,400);assert.equal(a.calls.length,0);
 assert.equal((await a.send({headers:{origin:'https://evil.test'}})).status,403);
});
test('valid notification forwards only payment id; alerts use deterministic event key',async()=>{
 const a=setup();assert.equal((await a.send({body:{type:'payment',data:{id:'111'},status:'approved',amount:0.01}})).status,200);
 assert.deepEqual(JSON.parse(a.calls[0].options.body),{paymentId:'111'});
 assert.equal(a.calls[0].u.href,'https://softgestao-connect.ivoryfluke9.chatgpt.site/api/admin/payment-reconcile');
 const alert=JSON.parse(a.calls[1].options.body);assert.equal(alert.source,'connect');assert.equal(alert.event_key,'connect:111:approved');assert.equal(alert.kind,'purchase');
});
test('retry on unavailable reconciliation or alert queue; sandbox never dispatches',async()=>{
 const a=setup({fail:true});assert.equal((await a.send()).status,503);assert.equal(a.calls.length,1);
 const b=setup({alertFail:true});assert.equal((await b.send()).status,503);assert.equal(b.calls.length,2);
 const c=setup({sandbox:true});assert.equal((await c.send()).status,200);assert.equal(c.calls.length,1);
});
