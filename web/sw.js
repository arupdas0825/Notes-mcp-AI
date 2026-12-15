const version='notebridge-shell-1'
const files=['/offline.html','/style.css','/vault.js','/icon.svg','/manifest.webmanifest']
self.addEventListener('install',event=>event.waitUntil(
  caches.open(version).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting())
))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith('notebridge-shell-')&&name!==version)await caches.delete(name)
  }
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(url.origin!==location.origin||event.request.method!=='GET')return
  if(files.includes(url.pathname)){
    event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname)))
  }else if(url.pathname==='/'&&event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')))
  }
})
