// Only public synthetic participant content; never cache authentication, admin, API or submissions.
const ROOT=new URL(self.registration.scope),SHELL='korssd-v18-shell-v11',PROJECTS='korssd-v18-projects-v1';
const shell=['app.mjs','storage.mjs','offline-client.mjs','offline.html','media/catalog.json','rev9/app.mjs','rev9/storage.mjs','rev9/offline-client.mjs','rev10/app.mjs','rev10/storage.mjs','rev10/offline-client.mjs','rev11/app.mjs','rev11/storage.mjs','rev11/offline-client.mjs'].map(s=>new URL(s,ROOT).href);
const mediaPath=u=>u.origin===ROOT.origin&&u.pathname.startsWith(ROOT.pathname)&&/^media\/[a-z0-9-]+\.jpg$/.test(u.pathname.slice(ROOT.pathname.length));
const clean=url=>{const u=new URL(url);u.search='';u.hash='';return u};
function projectURL(url){
 const u=clean(url);if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return null;
 const rel=u.pathname.slice(ROOT.pathname.length),m=/^projects\/([a-z0-9][a-z0-9-]{0,63})\/(?:index\.html|project\.json)?$/.exec(rel);
 if(!m||m[1].endsWith('-'))return null;
 return new URL('projects/'+m[1]+'/'+(rel.endsWith('project.json')?'project.json':''),ROOT).href;
}
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('korssd-v18-shell-')&&k!==SHELL).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function fetchFresh(key,request){
 const cache=await caches.open(PROJECTS);
 try{const r=await fetch(request,{cache:'no-store'});if(r.ok)try{await cache.put(key,r.clone())}catch{}return r}
 catch(e){const local=await cache.match(key);if(local)return local;throw e}
}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=clean(e.request.url);if(u.origin!==ROOT.origin)return;
 if(shell.includes(u.href)){e.respondWith(caches.open(SHELL).then(async c=>(await c.match(u.href))||fetch(e.request)));return}
 if(mediaPath(u)){e.respondWith(caches.open(PROJECTS).then(async c=>(await c.match(u.href))||fetch(e.request)));return}
 const key=projectURL(u.href);if(!key)return;
 e.respondWith(fetchFresh(key,e.request).catch(async()=>e.request.mode==='navigate'?(await caches.match(new URL('offline.html',ROOT).href))||new Response('Offline',{status:503}):new Response(JSON.stringify({error:'offline project not cached'}),{status:503,headers:{'Content-Type':'application/json'}})))
});
self.addEventListener('message',e=>{
 if(e.data?.type!=='CACHE_PROJECT'||!e.ports[0])return;
 const reply=e.ports[0];
 e.waitUntil((async()=>{
  try{
   const key=projectURL(e.data.url);if(!key||key.endsWith('project.json'))throw Error('invalid project URL');
   // Validate source and only fetch known same-origin participant files.
   if(!e.source?.url||projectURL(e.source.url)!==key)throw Error('invalid source');
   const data=new URL('project.json',key).href,c=await caches.open(PROJECTS);
   for(const u of [key,data]){const r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error('network');await c.put(u,r)}
   const cfg=await (await c.match(data)).json(),catalog=await (await caches.match(new URL('media/catalog.json',ROOT).href)).json();
   for(const id of new Set((cfg.lessons||[]).map(x=>x.photo).filter(Boolean))){
    if(!/^[a-z0-9-]+$/.test(id)||!Object.hasOwn(catalog,id))throw Error('unknown photo');
    const u=new URL('media/'+id+'.jpg',ROOT).href,r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error('photo unavailable');await c.put(u,r)
   }
   reply.postMessage({ok:true,revision:11})
  }catch{reply.postMessage({ok:false,revision:11})}
 })())
});
