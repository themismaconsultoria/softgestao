/* Instrumentação de intenções de contato. Sem ID configurado, nada é transmitido.
   Configurar ID GA4 aprovado em assets/measurement.js antes de ativar. Nunca enviar PII. */
(()=>{
 'use strict';
 const GA_ID=''; // G-XXXXXXXXXX (somente propriedade autorizada)
 const enabled=/^G-[A-Z0-9]+$/.test(GA_ID);
 const key='softgestao_analytics_consent';
 const allowed=new Set(['whatsapp_click','lead_form_whatsapp','diagnostico_concluido','diagnostico_whatsapp','phone_click','email_click']);
 let started=false,consent='denied';
 function read(){try{return localStorage.getItem(key)}catch{return null}}
 function save(value){try{localStorage.setItem(key,value)}catch{}}
 function start(){
   if(!enabled||started||consent!=='granted')return;
   started=true;
   window.dataLayer=window.dataLayer||[];
   window.gtag=function(){window.dataLayer.push(arguments)};
   window.gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
   window.gtag('consent','update',{analytics_storage:'granted'});
   window.gtag('js',new Date());
   window.gtag('config',GA_ID,{allow_google_signals:false,allow_ad_personalization_signals:false,page_location:location.origin+location.pathname,page_referrer:''});
   const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(GA_ID);document.head.append(s);
 }
 function event(name,params={}){
   if(!allowed.has(name))return;
   const safe={page_path:location.pathname};
   if(typeof params.solution==='string'&&/^[a-z]{1,30}$/.test(params.solution))safe.solution=params.solution;
   if(enabled&&started&&consent==='granted'&&typeof window.gtag==='function')window.gtag('event',name,safe);
 }
 window.SoftGestaoMeasure={event};
 document.addEventListener('click',e=>{
   const a=e.target.closest('a[href]');
   if(!a)return;
   const href=a.getAttribute('href');
   if(/^https:\/\/wa\.me\/5511977278197(?:\?|$)/.test(href))event(a.dataset.conversion==='diagnostico_whatsapp'?'diagnostico_whatsapp':'whatsapp_click');
   else if(href==='tel:+5511977278197')event('phone_click');
   else if(href==='mailto:comercial.softgestao@gmail.com')event('email_click');
 });
 if(!enabled)return;
 function settings(){
   if(document.getElementById('analytics-consent'))return;
   const banner=document.createElement('section');banner.id='analytics-consent';banner.className='consent-banner';banner.setAttribute('aria-label','Preferências de análise de visitas');
   banner.innerHTML='<strong>Preferências de análise</strong><p>Com sua autorização, usamos o Google Analytics para medir visitas e intenções de contato. Não enviamos respostas, nomes, telefones, e-mails ou mensagens nos eventos. <a href="/privacidade/">Política de Privacidade</a>.</p><div class="consent-actions"><button type="button" class="btn btn-primary" data-choice="granted">Aceitar análise</button><button type="button" class="btn btn-ghost" data-choice="denied">Recusar</button></div>';
   const choose=e=>{
     const choice=e.target.closest('button[data-choice]')?.dataset.choice;if(!choice)return;
     consent=choice;save(choice);
     if(choice==='granted'){start();window.gtag?.('consent','update',{analytics_storage:'granted'})}
     else if(started){window.gtag?.('consent','update',{analytics_storage:'denied'});location.reload()}
     banner.remove();
   };
   banner.addEventListener('click',choose);document.body.append(banner);
 }
 const remembered=read();if(remembered==='granted'){consent='granted';start()}else if(remembered!=='denied')settings();
 const button=document.createElement('button');button.type='button';button.className='consent-settings';button.textContent='Preferências de análise';button.addEventListener('click',settings);(document.querySelector('.copyright')||document.querySelector('footer')||document.body).append(' • ',button);
})();
