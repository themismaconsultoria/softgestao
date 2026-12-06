'use strict';
// Não armazenar páginas, sessões, respostas de API ou dados administrativos.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
 let data = {};
 try { data = event.data?.json() || {}; } catch {}
 const kinds = {purchase:'Nova compra confirmada',incident:'Problema operacional',test:'Notificação de teste'};
 const kind = Object.hasOwn(kinds,data.kind) ? data.kind : 'incident';
 const id = typeof data.id === 'string' && /^[a-f0-9-]{36}$/i.test(data.id) ? data.id : null;
 event.waitUntil(self.registration.showNotification('SoftGestão · '+kinds[kind], {
  body:'Abra a central de alertas para consultar os detalhes com segurança.',
  icon:'/admin/icon-gold-192.png',tag:id?'sg-alert-'+id:'sg-alert-'+kind,
  data:{path:'/admin/#alertas'},renotify:false
 }));
});
self.addEventListener('notificationclick', event => {
 event.notification.close();
 event.waitUntil((async()=>{
  const target = new URL('/admin/#alertas',self.location.origin).href;
  const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const win of windows){
   const url=new URL(win.url);
   if(url.origin===self.location.origin && url.pathname==='/admin/'){
    await win.navigate(target);return win.focus();
   }
  }
  return self.clients.openWindow(target);
 })());
});
