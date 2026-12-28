// Mode hint is limited to booleans; no auth/session/response data in this cache.
const MODE_KEY='korssd-v18-mode:'+new URL('../../',location.href).pathname;
export async function probeMode(){
 try{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
  let r;try{r=await fetch('../../api/mode',{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timer)}
  if(!r.ok&&r.status!==404)throw Error('mode unavailable');
  const m=r.ok?await r.json():null;if(r.ok&&m?.mode!=='local-demo')throw Error('invalid mode');
  const value={server:m?.mode==='local-demo',secure:m?.survey==='anonymous-code',known:true,online:true};
  try{localStorage.setItem(MODE_KEY,JSON.stringify({server:value.server,secure:value.secure}))}catch{}
  return value;
 }catch{
  try{const m=JSON.parse(localStorage.getItem(MODE_KEY));if(typeof m?.server==='boolean'&&typeof m.secure==='boolean')return {...m,known:true,online:false}}catch{}
  return {server:false,secure:false,known:false,online:false};
 }
}
export async function prepareOffline(label){
 if(!('serviceWorker' in navigator)||!window.isSecureContext){label.textContent='오프라인 준비 미지원 · 인쇄 대안 안내';return false}
 try{
  const existing=await navigator.serviceWorker.getRegistration(new URL('../../',location.href));
  if(!existing)await navigator.serviceWorker.register(new URL('../../sw.js',location.href));else if(navigator.onLine)await existing.update().catch(()=>{});
  const ready=await navigator.serviceWorker.ready;
  const project=new URL(location.pathname.replace(/index\.html$/,''),location.origin).href;
  // Old service worker may still control a newly opened page during replacement.
  // Wait for the active revision that includes the versioned modules, not an old success message.
  let result=false;
  for(let i=0;i<30;i++){
   if(!ready.active)throw Error('service worker inactive');
   const reply=await new Promise(resolve=>{
    const channel=new MessageChannel(),t=setTimeout(()=>{channel.port1.close();resolve(null)},15000);
    channel.port1.onmessage=e=>{clearTimeout(t);channel.port1.close();resolve(e.data)};
    ready.active.postMessage({type:'CACHE_PROJECT',url:project},[channel.port2])
   });
   if(reply?.revision===8){result=reply.ok===true;break}
   if(!navigator.onLine)break;
   await new Promise(r=>setTimeout(r,500));
  }
  const cache=await caches.open('korssd-v18-projects-v1'),cfg=await cache.match(new URL('project.json',project).href);
  if(await cache.match(project)&&cfg){
   const p=await cfg.json(),ids=[...new Set((p.lessons||[]).map(l=>l.photo).filter(Boolean))];
   const images=await Promise.all(ids.map(id=>cache.match(new URL('../../media/'+id+'.jpg',project).href)));
   const revision=await Promise.all(['app.mjs','storage.mjs','offline-client.mjs'].map(f=>caches.match(new URL('../../rev8/'+f,project).href)));
   if(images.every(Boolean)&&revision.every(Boolean)){label.textContent=result?'오프라인 준비 완료 · 이 사업 자료 저장됨':'오프라인 자료 사용 중 · 기존 저장본';return true}
  }
  label.textContent='오프라인 준비 미완료 · 온라인에서 다시 열어 주세요';return false;
 }catch{label.textContent='오프라인 준비 실패 · 연결 후 재시도';return false}
}
