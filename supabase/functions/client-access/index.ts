// SoftGestão: credenciais e autorização geridas exclusivamente no servidor.
const url = Deno.env.get("SUPABASE_URL") || "";
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const origins = new Set(["https://www.softgestao.com.br", "https://softgestao.com.br"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class Fault extends Error { constructor(public status: number, message: string) { super(message); } }
function initialPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return "Sg!" + Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("") + "9a";
}
async function api(path: string, method="GET", payload?: unknown, userToken?: string) {
  const res = await fetch(url + path, {
    method, headers: {apikey:secret, Authorization:"Bearer "+(userToken || secret), "Content-Type":"application/json", Prefer:"return=representation"},
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const data = await res.json().catch(()=>null);
  if (!res.ok) throw new Fault(res.status===401 ? 401 : 409, "Não foi possível concluir a operação. Confira os dados ou contate o suporte.");
  return data;
}
Deno.serve(async req => {
  const origin=req.headers.get("origin") || "";
  const cors: Record<string,string> = {"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
  if(origins.has(origin)) cors["Access-Control-Allow-Origin"]=origin;
  const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(origin&&!origins.has(origin))return reply({error:"Origem não permitida"},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return reply({error:"Método não permitido"},405);
  if(!url||!secret)return reply({error:"Serviço indisponível"},503);
  try {
    const auth=req.headers.get("authorization") || "";
    if(!auth.startsWith("Bearer "))throw new Fault(401,"Entre novamente.");
    const token=auth.slice(7);
    const user=await api("/auth/v1/user","GET",undefined,token);
    if(!user?.id||!uuid.test(user.id))throw new Fault(401,"Entre novamente.");
    const memberships=await api("/rest/v1/sg_members?select=role,client_id,must_change_password,access_after&user_id=eq."+user.id);
    const member=memberships?.[0];
    if(!member)throw new Fault(403,"Acesso não autorizado.");
    const body=await req.json().catch(()=>null);
    if(!body||typeof body.action!=="string")throw new Fault(400,"Solicitação inválida.");
    if(body.action==="change-password"){
      if(member.role!=="client")throw new Fault(403,"Acesso não autorizado.");
      const clients=await api("/rest/v1/sg_clients?select=id,active&id=eq."+member.client_id);
      if(!clients?.[0]?.active)throw new Fault(403,"Acesso bloqueado.");
      const issued=Number(JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")))?.iat||0);
      if(issued<Number(member.access_after||0))throw new Fault(401,"Sessão antiga. Entre com a nova senha inicial.");
      const password=body.password;
      if(typeof password!=="string"||password.length<12||password.length>72||/^Sg![0-9a-f]{48}9a$/.test(password)||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%&*?._-]/.test(password))throw new Fault(400,"Use pelo menos 12 caracteres, com maiúsculas, minúsculas, número e símbolo.");
      await api("/auth/v1/user","PUT",{password},token);
      await api("/rest/v1/sg_members?user_id=eq."+user.id+"&role=eq.client","PATCH",{must_change_password:false});
      return reply({ok:true});
    }
    if(member.role!=="admin")throw new Fault(403,"Somente a administração pode liberar acessos.");
    if(body.action==="status"){
      const rows=await api("/rest/v1/sg_members?select=client_id,must_change_password&role=eq.client");
      return reply({access:rows});
    }
    if(!["create","reset"].includes(body.action)||typeof body.client_id!=="string"||!uuid.test(body.client_id))throw new Fault(400,"Solicitação inválida.");
    const cid=body.client_id;
    const clients=await api("/rest/v1/sg_clients?select=id,email,active&id=eq."+cid);
    const client=clients?.[0];
    if(!client||!client.active)throw new Fault(409,"Ative o cliente antes de liberar acesso.");
    const email=String(client.email||"").trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new Fault(400,"Cadastre um e-mail válido primeiro.");
    const existing=await api("/rest/v1/sg_members?select=user_id&role=eq.client&client_id=eq."+cid);
    const password=initialPassword();
    if(body.action==="create"){
      if(existing.length)throw new Fault(409,"Este cliente já possui acesso. Use redefinir senha.");
      const result=await api("/auth/v1/admin/users","POST",{email,password,email_confirm:true});
      const created=result?.user??result;
      if(!created?.id||!uuid.test(created.id))throw new Fault(409,"Não foi possível criar o usuário.");
      await api("/rest/v1/sg_members","POST",{user_id:created.id,role:"client",client_id:cid,must_change_password:true});
    } else {
      if(existing.length!==1)throw new Fault(409,"Não existe um acesso único para este cliente.");
      const uid=existing[0].user_id;
      const result=await api("/auth/v1/admin/users/"+uid);
      const existingUser=result?.user??result;
      if(String(existingUser.email||"").toLowerCase()!==email)throw new Fault(409,"O e-mail do cadastro não corresponde ao login. Contate o suporte para ajustar com segurança.");
      // Bloqueia leitura antes de trocar a senha. Se a operação falhar, permanece bloqueado até nova redefinição.
      await api("/rest/v1/sg_members?user_id=eq."+uid+"&role=eq.client","PATCH",{must_change_password:true,access_after:Math.ceil(Date.now()/1000)});
      await api("/auth/v1/admin/users/"+uid,"PUT",{password});
    }
    return reply({ok:true,email,password});
  } catch(e) {
    return reply({error:e instanceof Fault?e.message:"Não foi possível concluir a operação."},e instanceof Fault?e.status:500);
  }
});
