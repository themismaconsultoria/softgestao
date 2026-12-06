import webpush from "npm:web-push@3.6.7";
// Todos os métodos administrativos autenticam o JWT no Auth e consultam o papel atual no banco.
// A ingestão e o processador de fila usam segredo independente, nunca exposto no navegador.
const env=(key:string)=>Deno.env.get(key)||"";
const url=env("SUPABASE_URL"),service=env("SUPABASE_SERVICE_ROLE_KEY");
const origins=new Set(["https://www.softgestao.com.br","https://softgestao.com.br"]);
const prefix="/rest/v1/";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
class HttpError extends Error{ constructor(public status:number,message:string){super(message);} }
function bad(message="Dados inválidos."):never{throw new HttpError(400,message);}
function validEndpoint(raw:unknown):raw is string{
 if(typeof raw!=="string"||raw.length>2048)return false;
 try{
  const u=new URL(raw);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&
  (u.hostname==="fcm.googleapis.com"||u.hostname==="updates.push.services.mozilla.com"||
   u.hostname==="web.push.apple.com"||u.hostname.endsWith(".push.apple.com")||
   u.hostname.endsWith(".notify.windows.com"))&&u.pathname.length>1;
 }catch{return false;}
}
function bytes(value:unknown,len:number){
 if(typeof value!=="string"||!/^[-_a-zA-Z0-9]+={0,2}$/.test(value))return false;
 try{const raw=atob(value.replace(/-/g,"+").replace(/_/g,"/").replace(/=+$/,""));return raw.length===len&&(len!==65||raw.charCodeAt(0)===4);}catch{return false;}
}
function keyConfig(){
 const pub=env("SG_VAPID_PUBLIC_KEY"),priv=env("SG_VAPID_PRIVATE_KEY"),subject=env("SG_VAPID_SUBJECT");
 return bytes(pub,65)&&bytes(priv,32)&&subject.startsWith("mailto:")?{publicKey:pub,privateKey:priv,subject}:null;
}
async function sameSecret(a:string,b:string){
 if(!a||!b||b.length<32||a.length>512)return false;
 const hash=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
 const [aa,bb]=await Promise.all([hash(a),hash(b)]);let diff=0;for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];return diff===0;
}
async function request(path:string,method="GET",body?:unknown,prefer?:string,authorization=service){
 if(!url||!service)throw new HttpError(503,"Servidor não configurado.");
 const headers:Record<string,string>={apikey:service,Authorization:"Bearer "+authorization,"Content-Type":"application/json"};
 if(prefer)headers.Prefer=prefer;
 const res=await fetch(url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error"});
 if(!res.ok)throw new HttpError(res.status===401?401:res.status===403?403:503,"Recurso protegido indisponível.");
 const value=await res.text();return value?JSON.parse(value):null;
}
const rpc=(fn:string,body:unknown)=>request(prefix+"rpc/"+fn,"POST",body);
const eq=(value:string)=>encodeURIComponent(value);
const devices=prefix+"sg_admin_push_devices";
async function isAdmin(id:string){
 const rows=await request(prefix+"sg_members?select=role&user_id=eq."+eq(id));
 return rows?.[0]?.role==="admin";
}
async function administrator(req:Request){
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer ")||auth.length<20)throw new HttpError(401,"Entre no painel.");
 const user=await request("/auth/v1/user","GET",undefined,undefined,auth.slice(7));
 if(!uuid.test(user?.id||"")||!await isAdmin(user.id))throw new HttpError(403,"Acesso não autorizado.");
 return user.id as string;
}
async function deviceFor(user:string,endpoint:unknown){
 if(!validEndpoint(endpoint))bad("Aparelho inválido.");
 const rows=await request(devices+"?select=id,user_id,endpoint,p256dh,auth_key,active,last_test_at&user_id=eq."+eq(user)+"&endpoint=eq."+eq(endpoint as string));
 return rows?.[0]||null;
}
async function send(device:any,kind:string,id:string){
 const vapid=keyConfig();if(!vapid)throw new HttpError(503,"Notificações não configuradas.");
 if(!validEndpoint(device.endpoint)||!bytes(device.p256dh,65)||!bytes(device.auth_key,16))throw new HttpError(400,"Aparelho inválido.");
 await webpush.sendNotification({endpoint:device.endpoint,keys:{p256dh:device.p256dh,auth:device.auth_key}},
 JSON.stringify({kind,id}),{TTL:86400,urgency:kind==="incident"?"high":"normal",timeout:10000,vapidDetails:vapid});
}
async function disable(id:string){await request(devices+"?id=eq."+eq(id),"PATCH",{active:false});}
async function drain(){
 if(!keyConfig())return {configured:false,claimed:0};
 const rows=await rpc("sg_admin_claim_push",{});let accepted=0,retry=0,failed=0;
 await Promise.all(rows.map(async(d:any)=>{
  let status="sent",code="accepted",next=new Date().toISOString();
  try{
   const live=await request(devices+"?id=eq."+eq(d.device_id)+"&select=id,active");
   if(!live?.[0]?.active||!await isAdmin(d.user_id)){status="cancelled";code="revoked";}
   else{await send(d,d.kind,d.alert_id);accepted++;}
  }catch(e:any){
   const http=Number(e?.statusCode||0);
   code=http?String(http):"delivery_error";
   if(http===404||http===410){await disable(d.device_id);status="failed";}
   else if(d.attempts>=5||[400,401,403,413].includes(http)){status="failed";}
   else{status="pending";next=new Date(Date.now()+Math.min(3600,60*5**(d.attempts-1))*1000).toISOString();}
   if(status==="pending")retry++;else failed++;
  }
  await request(prefix+"sg_admin_push_queue?id=eq."+eq(d.id)+"&lease=eq."+eq(d.lease)+"&status=eq.processing","PATCH",{status,last_code:code,next_attempt_at:next,lease:null,lease_until:null});
 }));
 return {configured:true,claimed:rows.length,accepted,retry,failed};
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
 if(origin&&origins.has(origin)){
  headers["Access-Control-Allow-Origin"]=origin;
  headers["Access-Control-Allow-Headers"]="authorization,apikey,content-type";
  headers["Access-Control-Allow-Methods"]="POST,OPTIONS";
 }
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!origins.has(origin))return reply({error:"Origem não autorizada."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Método inválido."},405);
 try{
  const raw=await req.text();if(raw.length>12000)bad();
  let b:any;try{b=JSON.parse(raw);}catch{bad();}
  if(!b||typeof b!=="object")bad();
  if(b.action==="ingest"||b.action==="drain"){
   if(origin||!await sameSecret(req.headers.get("X-SG-Event-Secret")||"",env("SG_ALERT_EVENT_SECRET")))throw new HttpError(403,"Acesso não autorizado.");
   if(b.action==="drain")return reply(await drain());
   if(typeof b.source!=="string"||!/^[a-z0-9_-]{1,40}$/.test(b.source)||typeof b.event_key!=="string"||b.event_key.length<1||b.event_key.length>160||
      !["purchase","incident"].includes(b.kind)||typeof b.title!=="string"||!b.title.trim()||b.title.length>120||
      typeof b.detail!=="string"||!b.detail.trim()||b.detail.length>500)bad("Evento inválido.");
   const id=await rpc("sg_admin_enqueue_alert",{p_source:b.source,p_event_key:b.event_key,p_kind:b.kind,p_title:b.title.trim(),p_detail:b.detail.trim()});
   // Mesmo se o push falhar, evento e fila já estão duráveis; rotina programada reprocessará.
   let delivery;try{delivery=await drain();}catch{delivery={pending:true};}
   return reply({id,delivery},202);
  }
  const user=await administrator(req);
  if(b.action==="status"){
   const vapid=keyConfig();
   const device=b.endpoint?await deviceFor(user,b.endpoint):null;
   const alerts=await rpc("sg_admin_list_alerts",{p_user:user});
   return reply({alerts,configured:!!vapid,public_key:vapid?.publicKey||null,device_registered:!!device?.active});
  }
  if(b.action==="subscribe"){
   if(!keyConfig())throw new HttpError(503,"Notificações não configuradas.");
   const s=b.subscription;
   if(!validEndpoint(s?.endpoint)||!bytes(s?.keys?.p256dh,65)||!bytes(s?.keys?.auth,16))bad("Inscrição inválida.");
   const ok=await rpc("sg_admin_register_push",{p_user:user,p_endpoint:s.endpoint,p_p256dh:s.keys.p256dh,p_auth:s.keys.auth});
   if(!ok)throw new HttpError(409,"O aparelho já pertence a outro administrador.");
   return reply({registered:true});
  }
  if(b.action==="unsubscribe"){
   const d=await deviceFor(user,b.endpoint);if(d)await disable(d.id);return reply({registered:false});
  }
  if(b.action==="read"){
   if(typeof b.id!=="string"||!uuid.test(b.id))bad();
   await request(prefix+"sg_admin_alert_reads?on_conflict=alert_id,user_id","POST",{alert_id:b.id,user_id:user},"resolution=ignore-duplicates,return=minimal");
   return reply({read:true});
  }
  if(b.action==="test"){
   const d=await deviceFor(user,b.endpoint);if(!d?.active)throw new HttpError(409,"Ative este aparelho antes do teste.");
   const cutoff=eq(new Date(Date.now()-60000).toISOString());
   const rows=await request(devices+"?id=eq."+eq(d.id)+"&active=eq.true&or=(last_test_at.is.null,last_test_at.lt."+cutoff+")","PATCH",{last_test_at:new Date().toISOString()},"return=representation");
   if(!rows?.length)throw new HttpError(429,"Aguarde um minuto antes de testar novamente.");
   try{await send(d,"test",crypto.randomUUID());}catch(e:any){if([404,410].includes(e?.statusCode))await disable(d.id);throw new HttpError(503,"O serviço de push não aceitou o teste. Confira a ativação.");}
   return reply({accepted:true});
  }
  bad("Ação inválida.");
 }catch(e){return reply({error:e instanceof HttpError?e.message:"Não foi possível concluir a operação."},e instanceof HttpError?e.status:500);}
});
