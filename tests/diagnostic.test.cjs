const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'../assets/diagnostic.js'),'utf8');
function fakeNode(tag){
 return {tag,children:[],dataset:{},attrs:{},textContent:'',append(...kids){this.children.push(...kids)},replaceChildren(...kids){this.children=kids},setAttribute(k,v){this.attrs[k]=v},focus(){},scrollIntoView(){}};
}
test('diagnóstico: 648 combinações, nove recomendações e WhatsApp sem envio automático',()=>{
 const goals={gestao:'sistemas-personalizados',vendas:'crm-personalizado',automacao:'inteligencia-artificial',site:'sites-profissionais',app:'aplicativos',google:'seo-presenca-google',redes:'gestao-redes-sociais',atendimento:'saude-e-atendimento',juridico:'legaltech'};
 const sectors=['varejo','servicos','juridico','saude','industria','outro'];
 const currents=['manual','sistema','novo','digital'];
 const timings=['breve','mes','planejando'];
 let values,events=[],valid=true,submitted;
 const result=fakeNode('div');
 const form={elements:{},addEventListener(type,fn){submitted=fn},reportValidity(){return valid}};
 const document={getElementById(id){return id==='diagnostic-form'?form:result},createElement:fakeNode};
 const FakeFormData=class{constructor(){return Object.entries(values)}};
 const window={SoftGestaoMeasure:{event:(name,params)=>events.push([name,params.solution])}};
 vm.runInNewContext(script,{document,window,FormData:FakeFormData});
 for(const [goal,slug] of Object.entries(goals))
 for(const sector of sectors)for(const current of currents)for(const timing of timings){
  values={goal,sector,current,timing};
  for(const [k,v] of Object.entries(values))form.elements[k]={options:[{text:v}],selectedIndex:0};
  submitted({preventDefault(){}});
  const links=result.children.filter(n=>n.tag==='a');
  assert.equal(links.length,2);
  assert.equal(links[0].href,'/solucoes/'+slug+'/');
  assert.equal(links[1].dataset.conversion,'diagnostico_whatsapp');
  const wa=new URL(links[1].href);
  assert.equal(wa.origin,'https://wa.me');assert.equal(wa.pathname,'/5511977278197');
  assert.match(wa.searchParams.get('text'),new RegExp('Necessidade: '+goal));
  assert.match(wa.searchParams.get('text'),new RegExp('Segmento: '+sector));
  assert.equal(result.children.find(n=>n.tag==='ol').children.length,3);
 }
 assert.equal(events.length,648);
 valid=false;submitted({preventDefault(){}});assert.equal(events.length,648);
});
test('medição GA4: nenhum script ou evento antes do consentimento; parâmetros sem PII',()=>{
 const code=fs.readFileSync(require('node:path').join(__dirname,'../assets/measurement.js'),'utf8');
 let click,choice,appended=[],storage=null,banner;
 const window={};
 const make=(tag)=>({tag,addEventListener(event,fn){if(tag==='section')choice=fn},setAttribute(){},remove(){},append(){}});
 const document={addEventListener(name,fn){click=fn},getElementById(){return null},createElement:make,head:{append(s){appended.push(s)}},body:{append(s){banner=s}},querySelector(){return null}};
 const localStorage={getItem(){return storage},setItem(k,v){storage=v}};
 vm.runInNewContext(code,{window,document,location:{pathname:'/diagnostico/',origin:'https://www.softgestao.com.br',reload(){}},localStorage});
 assert.equal(appended.length,0);
 window.SoftGestaoMeasure.event('diagnostico_concluido',{solution:'automacao',email:'privado@exemplo.com'});
 assert.equal(window.dataLayer,undefined);
 const select=(v)=>choice({target:{closest(){return {dataset:{choice:v}}}}});
 select('granted');
 assert.equal(storage,'granted');assert.equal(appended.length,1);
 assert.equal(appended[0].src,'https://www.googletagmanager.com/gtag/js?id=G-FCD95YGDGH');
 window.SoftGestaoMeasure.event('diagnostico_concluido',{solution:'automacao',email:'privado@exemplo.com',message:'nome e telefone'});
 click({target:{closest(){return {getAttribute(){return 'https://wa.me/5511977278197?text=Nome%20privado'},dataset:{conversion:'diagnostico_whatsapp'}}}}});
 const calls=window.dataLayer.map(x=>Array.from(x));
 const events=calls.filter(x=>x[0]==='event');
 assert.equal(events.length,2);assert.equal(events[0][1],'diagnostico_concluido');assert.equal(events[1][1],'diagnostico_whatsapp');
 assert.equal(events[0][2].solution,'automacao');assert.equal(events[0][2].page_path,'/diagnostico/');
 assert.equal(events[0][2].email,undefined);assert.equal(events[0][2].message,undefined);
 assert.ok(!JSON.stringify(events).includes('privado'));assert.ok(!JSON.stringify(events).includes('wa.me'));
});
