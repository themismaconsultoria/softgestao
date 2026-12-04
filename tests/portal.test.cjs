const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.textContent='';this.attrs={};}
 append(...args){this.children.push(...args);}
 replaceChildren(...args){this.children=args;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(){}
}
const walk=(e,fn)=>fn(e)||e.children.some(c=>walk(c,fn));
for(const area of ['admin','cliente']){
 test(area+': não pede credenciais ou carrega dados antes da ativação',()=>{
  const app=new Element('div');
  const ctx={window:{},document:{getElementById:()=>app,createElement:t=>new Element(t),body:{dataset:{area}}},fetch:()=>{throw Error('unexpected network request')}};
  vm.createContext(ctx);vm.runInContext(read('portal/app.js'),ctx);
  assert.ok(walk(app,e=>e.textContent.includes('A área está sendo preparada')));
  assert.equal(walk(app,e=>e.tagName==='FORM'),false);
  assert.match(read(area+'/index.html'),/noindex,nofollow/);
 });
}
test('migration: RLS e papéis restritos',()=>{
 const sql=read('supabase/migrations/20261204_softgestao_portal.sql');
 assert.match(sql,/enable row level security/);
 assert.match(sql,/revoke all on public.sg_members from anon, authenticated/);
 assert.match(sql,/grant select on public.sg_members to authenticated/);
 assert.match(sql,/m.client_id=%I.client_id/);
 assert.match(sql,/status='Aberto' and response is null/);
 assert.doesNotMatch(read('portal/config.js'),/sb_secret_|service_role/);
});

test('configuração aponta para o projeto exclusivo com chave publicável',()=>{const ctx={window:{}};vm.createContext(ctx);vm.runInContext(read('portal/config.js'),ctx);const cfg=ctx.window.SOFTGESTAO_CONFIG;assert.match(cfg.url,/^https:\/\/[a-z0-9]+\.supabase\.co$/);assert.match(cfg.publicKey,/^sb_publishable_[a-zA-Z0-9_-]+$/);});
