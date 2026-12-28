// Only public synthetic participant content; never cache authentication, admin, API or submissions.
const ROOT=new URL(self.registration.scope),SHELL='korssd-v18-shell-v13',PROJECTS='korssd-v18-projects-v1';
const shell=['app.mjs','storage.mjs','offline-client.mjs','offline.html','media/catalog.json','rev9/app.mjs','rev9/storage.mjs','rev9/offline-client.mjs','rev10/app.mjs','rev10/storage.mjs','rev10/offline-client.mjs','rev11/app.mjs','rev11/storage.mjs','rev11/offline-client.mjs','rev12/app.mjs','rev12/storage.mjs','rev12/offline-client.mjs','rev13/app.mjs','rev13/storage.mjs','rev13/offline-client.mjs','media/audio-catalog.json'].map(s=>new URL(s,ROOT).href);
const mediaPath=u=>u.origin===ROOT.origin&&u.pathname.startsWith(ROOT.pathname)&&/^media\/[a-z0-9-]+\.jpg$/.test(u.pathname.slice(ROOT.pathname.length));
const audioPath=u=>u.origin===ROOT.origin&&u.pathname.startsWith(ROOT.pathname)&&/^media\/audio\/[a-z0-9-]+\.mp3$/.test(u.pathname.slice(ROOT.pathname.length));
async function audioVerified(response,meta){
 if(response?.status!==200||!(response.headers.get('content-type')||'').startsWith('audio/'))return false;
 const b=await response.clone().arrayBuffer();if(b.byteLength!==meta.bytes)return false;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 return digest===meta.sha256
}
async function audioResponse(request,u){
 const catalog=await (await caches.match(new URL('media/audio-catalog.json',ROOT).href)).json(),id=u.pathname.split('/').pop().slice(0,-4);
 if(!Object.hasOwn(catalog,id))return new Response('Not found',{status:404});
 const cache=await caches.open(PROJECTS);let full=await cache.match(u.href);
 if(!full){if(isOffline())return new Response('Offline',{status:503});try{full=await boundedFetch(u.href,15000);if(!await audioVerified(full,catalog[id]))return new Response('Invalid audio',{status:503});await cache.put(u.href,full.clone())}catch{return new Response('Offline',{status:503})}}
 const range=request.headers.get('range');if(!range)return full;
 // Safari requests audio byte ranges; reconstruct an exact 206 from the full stored MP3.
 const bytes=await full.arrayBuffer(),len=bytes.byteLength,m=/^bytes=(\d*)-(\d*)$/i.exec(range);
 if(!m||(!m[1]&&!m[2])||len===0)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+len}});
 const start=m[1]?Number(m[1]):Math.max(0,len-Number(m[2])),end=m[1]&&m[2]?Math.min(len-1,Number(m[2])):len-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=len||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+len}});
 return new Response(bytes.slice(start,end+1),{status:206,headers:{'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+end+'/'+len,'Content-Length':String(end-start+1)}})
}
const clean=url=>{const u=new URL(url);u.search='';u.hash='';return u};
function projectURL(url){
 const u=clean(url);if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return null;
 const rel=u.pathname.slice(ROOT.pathname.length),m=/^projects\/([a-z0-9][a-z0-9-]{0,63})\/(?:index\.html|project\.json)?$/.exec(rel);
 if(!m||m[1].endsWith('-'))return null;
 return new URL('projects/'+m[1]+'/'+(rel.endsWith('project.json')?'project.json':''),ROOT).href;
}
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('korssd-v18-shell-')&&k!==SHELL).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function boundedFetch(request,ms=5000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(request,{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timer)}
}
const isOffline=()=>self.navigator?.onLine===false;
function validProjectResponse(key,r){
 const type=(r.headers.get('content-type')||'').toLowerCase();
 return r.ok&&new URL(r.url).origin===ROOT.origin&&(key.endsWith('project.json')?type.includes('json'):type.includes('text/html'));
}
async function fetchFresh(key,request){
 const cache=await caches.open(PROJECTS),local=await cache.match(key);
 // Do not attempt an unnecessary network fetch when the browser already knows it is offline.
 if(isOffline()){if(local)return local;throw Error('offline')}
 try{
  const r=await boundedFetch(request);
  if(validProjectResponse(key,r)){try{await cache.put(key,r.clone())}catch{}return r}
  // A temporary server error or unexpected content (e.g. a captive portal) must not replace the stored copy.
  if(local&&(r.status>=500||r.status===408||r.status===429||r.ok))return local;
  return r
 }catch(e){if(local)return local;throw e}
}
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=clean(e.request.url);if(u.origin!==ROOT.origin)return;
 if(shell.includes(u.href)){e.respondWith(caches.open(SHELL).then(async c=>(await c.match(u.href))||fetch(e.request)));return}
 if(audioPath(u)){e.respondWith(audioResponse(e.request,u));return}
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
   if(isOffline())throw Error('offline');
   // Fetch and validate the complete public synthetic project before updating the stored assets.
   const [html,config]=await Promise.all([boundedFetch(key,10000),boundedFetch(data,10000)]);
   if(!validProjectResponse(key,html)||!validProjectResponse(data,config))throw Error('network');
   const cfg=await config.clone().json(),catalog=await (await caches.match(new URL('media/catalog.json',ROOT).href)).json();
   if(cfg.demo!==true||!Array.isArray(cfg.lessons)||key!==new URL('projects/'+cfg.id+'/',ROOT).href)throw Error('invalid project data');
   const images=await Promise.all([...new Set(cfg.lessons.map(x=>x.photo).filter(Boolean))].map(async id=>{
    if(!/^[a-z0-9-]+$/.test(id)||!Object.hasOwn(catalog,id))throw Error('unknown photo');
    const u=new URL('media/'+id+'.jpg',ROOT).href,r=await boundedFetch(u,10000);
    if(!r.ok||new URL(r.url).origin!==ROOT.origin||!(r.headers.get('content-type')||'').startsWith('image/'))throw Error('photo unavailable');
    return [u,r]
   }));
   const audioCatalog=await (await caches.match(new URL('media/audio-catalog.json',ROOT).href)).json();
   const audios=await Promise.all([...new Set((cfg.days||[]).map(x=>x.narration?.id).filter(Boolean))].map(async id=>{
    if(!/^[a-z0-9-]+$/.test(id)||!Object.hasOwn(audioCatalog,id))throw Error('unknown audio');
    const u=new URL('media/audio/'+id+'.mp3',ROOT).href,old=await c.match(u);
    if(old&&await audioVerified(old,audioCatalog[id]))return [u,old];
    const r=await boundedFetch(u,15000);
    if(new URL(r.url).origin!==ROOT.origin||!await audioVerified(r,audioCatalog[id]))throw Error('audio unavailable');
    return [u,r]
   }));
   for(const [u,r] of [...images,...audios])await c.put(u,r);
   await c.put(data,config);await c.put(key,html);
   reply.postMessage({ok:true,revision:13})
  }catch{reply.postMessage({ok:false,revision:13})}
 })())
});
