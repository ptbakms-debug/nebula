/* Service worker NEBULA: hanya menampilkan notifikasi. Sengaja tidak menyimpan cache,
   supaya pembaruan aplikasi langsung terpakai. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

self.addEventListener('push',e=>{
  let d={};
  try{ d=e.data?e.data.json():{}; }catch(err){}
  // Setiap push wajib menampilkan notifikasi; bila tidak, browser bisa mencabut izinnya.
  e.waitUntil(self.registration.showNotification(String(d.title||'NEBULA'),{
    body:String(d.body||'Ada pengingat dari NEBULA.'),
    tag:String(d.tag||'nebula'),
    renotify:true,
    icon:'icon-192.png',
    badge:'badge-96.png',
    data:{url:String(d.url||'/')}
  }));
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=new URL((e.notification.data&&e.notification.data.url)||'/',self.location.origin);
  if(url.origin!==self.location.origin) return;
  e.waitUntil((async()=>{
    const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const c=all.find(x=>new URL(x.url).origin===url.origin);
    if(c){
      try{ await c.focus(); c.postMessage({nebula:'open',hash:url.hash}); return; }catch(err){}
    }
    await self.clients.openWindow(url.href);
  })());
});
