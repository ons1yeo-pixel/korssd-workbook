// Mode hint is limited to booleans; no auth/session/response data in this cache.
const MODE_KEY='korssd-v18-mode:'+new URL('../../',location.href).pathname;
const REVISION=13;
function cachedMode(){
 try{const m=JSON.parse(localStorage.getItem(MODE_KEY));if(typeof m?.server==='boolean'&&typeof m.secure==='boolean')return {...m,known:true,online:false}}catch{}
 return {server:false,secure:false,known:false,online:false};
}
export async function probeMode(){
 if(navigator.onLine===false)return cachedMode();
 try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
  let r;try{r=await fetch('../../api/mode',{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timer)}
  if(!r.ok&&r.status!==404)throw Error('mode unavailable');
  const m=r.ok?await r.json():null;if(r.ok&&m?.mode!=='local-demo')throw Error('invalid mode');
  const value={server:m?.mode==='local-demo',secure:m?.survey==='anonymous-code',known:true,online:true};
  try{localStorage.setItem(MODE_KEY,JSON.stringify({server:value.server,secure:value.secure}))}catch{}
  return value;
 }catch{return cachedMode()}
}
async function cachedProject(project){
 try{
  const cache=await caches.open('korssd-v18-projects-v1'),html=await cache.match(project),cfg=await cache.match(new URL('project.json',project).href);
  if(!html||!cfg)return false;
  const [markup,p]=await Promise.all([html.text(),cfg.json()]);
  if(!markup.includes('../../rev'+REVISION+'/app.mjs')||p.demo!==true||!Array.isArray(p.lessons))return false;
  const ids=[...new Set(p.lessons.map(l=>l.photo).filter(Boolean))];
  const audioIds=(p.days||[]).map(d=>d.narration?.id).filter(Boolean);
  const [images,modules,audios]=await Promise.all([
   Promise.all(ids.map(id=>cache.match(new URL('../../media/'+id+'.jpg',project).href))),
   Promise.all(['app.mjs','storage.mjs','offline-client.mjs'].map(f=>caches.match(new URL('../../rev'+REVISION+'/'+f,project).href))),
   Promise.all(audioIds.map(id=>cache.match(new URL('../../media/audio/'+id+'.mp3',project).href)))
  ]);
  return images.every(Boolean)&&modules.every(Boolean)&&audios.every(Boolean)
 }catch{return false}
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function controlReady(ms=4000){
 const deadline=Date.now()+ms;while(!navigator.serviceWorker.controller&&Date.now()<deadline)await pause(100);return !!navigator.serviceWorker.controller
}
export async function prepareOffline(label){
 if(!('serviceWorker' in navigator)||!window.isSecureContext){label.textContent='오프라인 준비 미지원 · 인쇄 대안 안내';return false}
 const project=new URL(location.pathname.replace(/index\.html$/,''),location.origin).href;
 const stored=async()=>{if(await cachedProject(project)&&navigator.serviceWorker.controller){label.textContent='오프라인 자료 사용 중 · 기존 저장본';return true}label.textContent='오프라인 준비 미완료 · 온라인에서 다시 열어 주세요';return false};
 // Known offline: never wait for a network cache-refresh reply.
 if(navigator.onLine===false)return stored();
 try{
  const existing=await navigator.serviceWorker.getRegistration(new URL('../../',location.href)),script=new URL('../../sw.js',location.href);
  if(!existing)await navigator.serviceWorker.register(script,{updateViaCache:'none'});
  else{try{await navigator.serviceWorker.register(script,{updateViaCache:'none'});await existing.update()}catch{}}
  // Bounded wait: an interrupted setup should not leave the learner waiting indefinitely.
  const ready=await Promise.race([navigator.serviceWorker.ready.then(()=>true),pause(8000).then(()=>false)]);
  if(!ready)return stored();
  await controlReady();
  const deadline=Date.now()+26000;
  let result=false;
  while(Date.now()<deadline&&navigator.onLine!==false){
   const registration=await navigator.serviceWorker.getRegistration(new URL('../../',location.href));if(!registration?.active)break;
   const reply=await new Promise(resolve=>{
    const channel=new MessageChannel(),t=setTimeout(()=>{channel.port1.close();resolve(null)},20000);
    channel.port1.onmessage=e=>{clearTimeout(t);channel.port1.close();resolve(e.data)};
    registration.active.postMessage({type:'CACHE_PROJECT',url:project},[channel.port2])
   });
   if(reply?.revision===REVISION){result=reply.ok===true;break}
   await pause(500)
  }
  if(result&&navigator.serviceWorker.controller&&await cachedProject(project)){label.textContent='오프라인 준비 완료 · 이 사업 자료 저장됨';return true}
  return stored();
 }catch{return stored()}
}
