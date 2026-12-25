self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{try{const s=await self.registration.pushManager.getSubscription();if(s)await s.unsubscribe();}finally{await self.registration.unregister();}})()));
