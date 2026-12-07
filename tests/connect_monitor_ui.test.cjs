const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(process.argv[2]||'portal/app.js','utf8');
const start=source.indexOf(' const monitorLabels='),end=source.indexOf(' // Apenas catálogo comercial interno.',start);
assert.ok(start>=0&&end>start);
const snapshot={version:1,scope:'platform',generatedAt:'2026-12-07T15:00:00Z',campaignSendingEnabled:false,externalAlertsSent:false,queue:{overdue_simulations:1,paused_simulations:0,completed_simulations:2},pilot:{attempts:1,failed:0,uncertain:0,unconfirmed:1,delivered:0,conflicting:0},billing:{live_review:1,test_review:0,live_stuck:0},notices:[{code:'pilot_unconfirmed',severity:'attention',quantity:1,kind:'real_pilot'},{code:'payment_review',severity:'attention',quantity:1,kind:'real_billing'},{code:'simulation_overdue',severity:'info',quantity:1,kind:'simulation'}]};
function setup(data=snapshot, reject=false){
 let calls=[],changed=[];
 const el=(tag,cls,text)=>({tag,cls,textContent:text||'',children:[],append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c},setAttribute(){}});
 const add=(p,...c)=>{p.append(...c);return p};
 const ctx={el,add,box:(t,...c)=>add(el('section','box',t),...c),button:(t,f)=>Object.assign(el('button','',t),{click:f}),metric:(t,v,d)=>el('div','',t+' '+v+' '+d),change:v=>changed.push(v),req:async(path)=>{calls.push(path);if(reject)throw Error();return data}};
 vm.createContext(ctx);vm.runInContext(source.slice(start,end)+'\nthis.validate=validConnectMonitor;this.render=connectMonitorBox;',ctx);
 return {ctx,calls,changed};
}
const texts=node=>[node.textContent,...node.children.flatMap(texts)].join(' ');
test('monitor accepts real schema and disallows false metrics, duplicate and mismatched category',()=>{
 const {ctx}=setup();assert.equal(ctx.validate(snapshot),true);
 for(const edit of [d=>d.notices.push(d.notices[0]),d=>d.notices[0].kind='simulation',d=>d.notices.splice(0,1),d=>d.billing.live_review=-1,d=>d.pilot.delivered=2,d=>d.externalAlertsSent=true,d=>d.scope='company',d=>d.notices[0].quantity=2]){const d=structuredClone(snapshot);edit(d);assert.equal(ctx.validate(d),false)}
});
test('display separates pilot, real operations and simulations; alert button opens existing center',async()=>{
 const {ctx,calls,changed}=setup();const tree=ctx.render(()=>true);await new Promise(r=>setImmediate(r));
 const t=texts(tree);assert.match(t,/Operações reais de pagamento/);assert.match(t,/Piloto do WhatsApp \(teste\)/);assert.match(t,/Simulações e pagamentos de teste/);assert.match(t,/não gera notificações/);assert.match(t,/Pagamento real em revisão/);
 assert.deepEqual(calls,['/functions/v1/connect-overview?monitor=1']);tree.children.at(-1).click();assert.deepEqual(changed,['Alertas']);
});
test('failure shows unavailable; stale session does not display result',async()=>{
 let s=setup(undefined,true);let tree=s.ctx.render(()=>true);await new Promise(r=>setImmediate(r));assert.match(texts(tree),/Monitoramento indisponível/);assert.doesNotMatch(texts(tree),/Nenhuma pendência/);
 s=setup();tree=s.ctx.render(()=>false);await new Promise(r=>setImmediate(r));assert.doesNotMatch(texts(tree),/Pagamento real em revisão/);
});
test('existing SaaS guard and placement preserved',()=>{assert.match(source,/function saasView\(\)\{\s*if\(!admin\|\|member\?\.role!=='admin'\|\|!session\)return;/);assert.match(source,/main\.append\(connectMonitorBox\(current\),activeBox\)/)});
