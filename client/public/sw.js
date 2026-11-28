// Do not cache personal information or API responses.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate') event.respondWith(fetch(event.request).catch(()=>new Response('<html lang="uk"><meta charset="utf-8"><h1>NutriPlan</h1><p>Потрібне підключення до Інтернету.</p></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}})));
});
