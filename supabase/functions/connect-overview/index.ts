// Proxy de leitura: autentica a administração e nunca entrega segredos ao navegador.
const env=(k:string)=>Deno.env.get(k)||"";
const originSet=new Set(["https://www.softgestao.com.br","https://softgestao.com.br"]);
const connectURL="https://softgestao-connect.ivoryfluke9.chatgpt.site/api/admin/overview";
const keys={queue:["overdue_simulations","paused_simulations","completed_simulations"],pilot:["attempts","failed","uncertain","unconfirmed","delivered","conflicting"],billing:["live_review","test_review","live_stuck"]};
const count=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const clean=(d:any,ks:string[])=>d&&ks.every(k=>count(d[k]))?Object.fromEntries(ks.map(k=>[k,d[k]])):null;
const rules:Record<string,[string,string]>={pilot_failed:["attention","real_pilot"],pilot_uncertain:["attention","real_pilot"],pilot_unconfirmed:["attention","real_pilot"],pilot_conflicting:["attention","real_pilot"],payment_review:["attention","real_billing"],payment_stuck:["attention","real_billing"],test_payment_review:["info","test_billing"],simulation_overdue:["info","simulation"],simulation_paused:["info","simulation"]};
function monitorResponse(d:any){
 if(d?.version!==1||d.scope!=="platform"||!validDate(d.generatedAt)||d.campaignSendingEnabled!==false||d.externalAlertsSent!==false)return null;
 const queue=clean(d.queue,keys.queue),pilot=clean(d.pilot,keys.pilot),billing=clean(d.billing,keys.billing);
 if(!queue||!pilot||!billing||!Array.isArray(d.notices)||d.notices.length>9)return null;
 const seen=new Set<string>(),notices=[];
 for(const n of d.notices){const rule=typeof n?.code==="string"&&Object.hasOwn(rules,n.code)?rules[n.code]:null;if(!rule||seen.has(n.code)||n.severity!==rule[0]||n.kind!==rule[1]||!count(n.quantity)||n.quantity===0)return null;seen.add(n.code);notices.push({code:n.code,severity:rule[0],kind:rule[1],quantity:n.quantity})}
 return {version:1,scope:"platform",generatedAt:d.generatedAt,campaignSendingEnabled:false,externalAlertsSent:false,queue,pilot,billing,notices};
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const validDate=(x:unknown)=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin&&originSet.has(origin)){headers["Access-Control-Allow-Origin"]=origin;headers["Access-Control-Allow-Headers"]="authorization,apikey,content-type";headers["Access-Control-Allow-Methods"]="GET,OPTIONS";}
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
 if(origin&&!originSet.has(origin))return reply({error:"Origem não autorizada."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="GET")return reply({error:"Método inválido."},405);
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer ")||auth.length<20)return reply({error:"Entre no painel."},401);
 const url=env("SUPABASE_URL"),service=env("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!service)return reply({error:"Integração indisponível."},503);
 const call=(path:string,authorization:string)=>fetch(url+path,{headers:{apikey:service,Authorization:authorization},redirect:"error",signal:AbortSignal.timeout(8000)});
 try{
  const userRes=await call("/auth/v1/user",auth);
  if(!userRes.ok)return reply({error:"Entre novamente."},userRes.status===401||userRes.status===403?401:503);
  const user=await userRes.json();
  if(!uuid.test(user?.id||""))return reply({error:"Acesso não autorizado."},403);
  const roleRes=await call("/rest/v1/sg_members?select=role&user_id=eq."+encodeURIComponent(user.id),"Bearer "+service);
  if(!roleRes.ok)return reply({error:"Não foi possível verificar o acesso."},503);
  const roles=await roleRes.json();
  if(!Array.isArray(roles)||roles[0]?.role!=="admin")return reply({error:"Acesso não autorizado."},403);
  const secret=env("SG_CONNECT_OVERVIEW_SECRET"),platform=env("SG_CONNECT_SITE_ACCESS_TOKEN");
  if(secret.length<32||!platform)return reply({error:"Integração aguardando configuração."},503);
  const monitor=new URL(req.url).searchParams.get("monitor")==="1";
  const res=await fetch(connectURL+(monitor?"?monitor=1":""),{headers:{"OAI-Sites-Authorization":"Bearer "+platform,"X-SG-Connect-Secret":secret,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!res.ok)return reply({error:"Connect temporariamente indisponível."},503);
  const d=await res.json();
  if(monitor){const data=monitorResponse(d);return data?reply(data):reply({error:"Resposta de monitoramento incompatível."},503);}
  if(d?.version!==1||d.product!=="connect"||d.environment!=="private-development"||!Number.isSafeInteger(d.workspace_count)||d.workspace_count<0||!Number.isSafeInteger(d.workspaces_updated_7d)||d.workspaces_updated_7d<0||d.workspaces_updated_7d>d.workspace_count||!(d.last_sync_at===null||validDate(d.last_sync_at))||!validDate(d.generated_at)||d.subscriptions!==null||d.confirmed_revenue!==null||d.real_messages!==null)return reply({error:"Resposta incompatível."},503);
  // Lista explícita: descarta campos inesperados e não encaminha payload nem credenciais.
  return reply({version:1,product:"connect",environment:"private-development",workspace_count:d.workspace_count,workspaces_updated_7d:d.workspaces_updated_7d,last_sync_at:d.last_sync_at,generated_at:d.generated_at,subscriptions:null,confirmed_revenue:null,real_messages:null});
 }catch{return reply({error:"Connect temporariamente indisponível."},503);}
});
