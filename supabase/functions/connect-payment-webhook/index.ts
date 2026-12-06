// Public ingress: provider signature, then private Connect reconciliation, then durable alert ingestion.
const env=(key:string)=>Deno.env.get(key)||"";
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const target="https://softgestao-connect.ivoryfluke9.chatgpt.site/api/admin/payment-reconcile";
async function verifySignature(req:Request,id:string,secret:string){
 const signature=req.headers.get("x-signature")||"",requestId=req.headers.get("x-request-id")||"";
 if(signature.length>256||!requestId||requestId.length>128||!/^[a-zA-Z0-9-]+$/.test(requestId))return false;
 const parts=signature.split(",").map(v=>v.trim().split("="));
 const ts=parts.filter(p=>p[0]==="ts"),v1=parts.filter(p=>p[0]==="v1");
 if(ts.length!==1||v1.length!==1||!/^\d{10}$|^\d{13}$/.test(ts[0][1]||"")||!(/^[0-9a-f]{64}$/i.test(v1[0][1]||"")))return false;
 const timestamp=Number(ts[0][1])*(ts[0][1].length===10?1000:1);
 // Retries can arrive late; replay is harmless because reconciliation reads the latest provider state and deduplicates.
 if(timestamp>Date.now()+5*60000)return false;
 const manifest="id:"+id+";request-id:"+requestId+";ts:"+ts[0][1]+";";
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const bytes=Uint8Array.from(v1[0][1].match(/../g)!,h=>parseInt(h,16));
 return await crypto.subtle.verify("HMAC",key,bytes,encoder.encode(manifest));
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return respond({error:"Método inválido."},405);
 if(req.headers.has("origin"))return respond({error:"Origem inválida."},403);
 const signatureSecret=env("SG_CONNECT_MP_WEBHOOK_SECRET"),bridge=env("SG_CONNECT_PAYMENT_BRIDGE_SECRET"),site=env("SG_CONNECT_SITE_ACCESS_TOKEN");
 // Fail closed; publishing the function alone never activates provider processing.
 if(!signatureSecret||bridge.length<32||!site)return respond({error:"Pagamentos desativados."},503);
 try{
  const url=new URL(req.url),id=url.searchParams.get("data.id")||"",topic=url.searchParams.get("type");
  if(!/^\d{1,25}$/.test(id)||topic!=="payment"||url.searchParams.getAll("data.id").length!==1)return respond({error:"Notificação inválida."},400);
  if(!await verifySignature(req,id,signatureSecret))return respond({error:"Assinatura inválida."},401);
  if(Number(req.headers.get("content-length")||0)>16000)return respond({error:"Notificação inválida."},413);
  const raw=await req.text();if(raw.length>16000)return respond({error:"Notificação inválida."},413);
  let payload;try{payload=JSON.parse(raw)}catch{return respond({error:"Notificação inválida."},400)}
  if(payload?.type!=="payment"||String(payload?.data?.id)!==id)return respond({error:"Notificação incompatível."},400);
  const res=await fetch(target,{method:"POST",headers:{"Content-Type":"application/json","OAI-Sites-Authorization":"Bearer "+site,"X-SG-Connect-Payment-Secret":bridge},body:JSON.stringify({paymentId:id}),redirect:"error",signal:AbortSignal.timeout(14000)});
  if(!res.ok){
   // Permanent invalid/wrong merchant notifications cannot produce access or alerts.
   if(res.status===422||res.status===400)return respond({ignored:true});
   return respond({error:"Conciliação indisponível; tente novamente."},503);
  }
  const result=await res.json();
  if(!Array.isArray(result?.events)||result.events.length>20)return respond({error:"Conciliação incompatível."},503);
  if(result.events.length){
   const alertSecret=env("SG_ALERT_EVENT_SECRET"),supabase=env("SUPABASE_URL");
   if(alertSecret.length<32||!supabase)return respond({error:"Entrega de alerta pendente."},503);
   for(const e of result.events){
    if(typeof e.event_key!=="string"||!e.event_key.startsWith("connect:"+id+":")||e.event_key.length>160||!["purchase","incident"].includes(e.kind)||typeof e.title!=="string"||e.title.length>120||typeof e.detail!=="string"||e.detail.length>500)return respond({error:"Evento incompatível."},503);
    // Stable event keys are deduplicated by the institutional alert queue. A failure returns retry; no fake notification is emitted.
    const sent=await fetch(supabase+"/functions/v1/admin-alerts",{method:"POST",headers:{"Content-Type":"application/json","X-SG-Event-Secret":alertSecret},body:JSON.stringify({action:"ingest",source:"connect",event_key:e.event_key,kind:e.kind,title:e.title,detail:e.detail}),redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!sent.ok)return respond({error:"Entrega de alerta pendente."},503);
   }
  }
  return respond({received:true});
 }catch{return respond({error:"Notificação temporariamente indisponível."},503)}
});
