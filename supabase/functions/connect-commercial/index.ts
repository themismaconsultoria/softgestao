// Gestão comercial: autentica administradores e usa credencial exclusiva de escrita.
const env=(k:string)=>Deno.env.get(k)||"";
const originSet=new Set(["https://www.softgestao.com.br","https://softgestao.com.br"]);
const connectURL="https://softgestao-connect.ivoryfluke9.chatgpt.site/api/admin/commercial";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const validDate=(x:unknown)=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 if(origin&&originSet.has(origin)){headers["Access-Control-Allow-Origin"]=origin;headers["Access-Control-Allow-Headers"]="authorization,apikey,content-type";headers["Access-Control-Allow-Methods"]="GET,POST,OPTIONS";}
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
 if(origin&&!originSet.has(origin))return reply({error:"Origem não autorizada."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="GET"&&req.method!=="POST")return reply({error:"Método inválido."},405);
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
  const secret=env("SG_CONNECT_COMMERCIAL_SECRET"),platform=env("SG_CONNECT_SITE_ACCESS_TOKEN");
  if(secret.length<32||!platform)return reply({error:"Gestão comercial aguardando configuração."},503);
  let body:string|undefined;
  if(req.method==="POST"){
   if(!origin||!originSet.has(origin))return reply({error:"Origem inválida."},403);
   if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Formato inválido."},415);
   if(Number(req.headers.get("content-length")||0)>8192)return reply({error:"Dados muito grandes."},413);
   const raw=await req.text();if(new TextEncoder().encode(raw).length>8192)return reply({error:"Dados muito grandes."},413);
   let data;try{data=JSON.parse(raw)}catch{return reply({error:"Dados inválidos."},400)}
   if(!data||typeof data!=="object"||!["configure_plan","grant_manual","suspend","cancel"].includes(data.action))return reply({error:"Ação inválida."},400);
   // Actor always comes from the verified Supabase identity, never the submitted body.
   const allowed=data.action==="configure_plan"?["action","planId","priceCents","contacts","campaigns","automations","deals","seats"]:data.action==="grant_manual"?["action","companyId","planId","days"]:["action","companyId"];
   const action=Object.fromEntries(allowed.map(k=>[k,data[k]]));body=JSON.stringify({...action,actor:user.id});
  }
  const res=await fetch(connectURL,{method:req.method,headers:{"OAI-Sites-Authorization":"Bearer "+platform,"X-SG-Connect-Commercial-Secret":secret,Accept:"application/json","Content-Type":"application/json"},...(body?{body}:{}),redirect:"error",signal:AbortSignal.timeout(8000)});
  const d=await res.json().catch(()=>null);
  if(!res.ok){
   if([400,404,409,422].includes(res.status)&&typeof d?.error==="string"&&d.error.length<=500)return reply({error:d.error},res.status);
   return reply({error:"Gestão comercial temporariamente indisponível."},503);
  }
  if(req.method==="POST")return d?.ok===true?reply({ok:true}):reply({error:"Resposta incompatível."},503);
  if(!Array.isArray(d?.catalog)||!Array.isArray(d?.companies)||d.catalog.length!==3||d.companies.length>200)return reply({error:"Resposta incompatível."},503);
  const plans=["essential","professional","business"],statuses=["development","trial","manual","paid","expired","suspended","canceled"];
  const number=(x:unknown,max:number)=>Number.isSafeInteger(x)&&Number(x)>=0&&Number(x)<=max;
  const catalog=d.catalog.map((p:any)=>{
   if(!plans.includes(p.id)||typeof p.name!=="string"||p.name.length>100||!(p.priceCents===null||number(p.priceCents,10000000))||!number(p.contacts,2000)||!number(p.campaigns,500)||!number(p.automations,500)||!number(p.deals,1000)||!number(p.seats,100))throw Error("catalog");
   return {id:p.id,name:p.name,priceCents:p.priceCents,contacts:p.contacts,campaigns:p.campaigns,automations:p.automations,deals:p.deals,seats:p.seats};
  });
  const companies=d.companies.map((c:any)=>{
   if(!uuid.test(c.id)||typeof c.name!=="string"||c.name.length>100||!validDate(c.createdAt)||!statuses.includes(c.status)||!(c.plan_id===null||c.plan_id==="trial"||plans.includes(c.plan_id))||!(c.starts_at===null||validDate(c.starts_at))||!(c.ends_at===null||validDate(c.ends_at)))throw Error("company");
   return {id:c.id,name:c.name,createdAt:c.createdAt,status:c.status,plan_id:c.plan_id,starts_at:c.starts_at,ends_at:c.ends_at};
  });
  const billing=d.billing;
  const keys=["approved_orders","approved_amount_cents","review_orders","pending_orders"];
  if(billing!==undefined&&(!billing||keys.some(k=>!number(billing[k],Number.MAX_SAFE_INTEGER))))return reply({error:"Resposta incompatível."},503);
  return reply({catalog,companies,limit:200,billing:billing?Object.fromEntries(keys.map(k=>[k,billing[k]])):null});
 }catch{return reply({error:"Gestão comercial temporariamente indisponível."},503);}
});
