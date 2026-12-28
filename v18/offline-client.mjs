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
  if(!existing)await navigator.serviceWorker.register(new URL('../../sw.js',location.href));
  const ready=await navigator.serviceWorker.ready;
  if(!ready.active)throw Error('service worker inactive');
  const project=new URL(location.pathname.replace(/index\.html$/,''),location.origin).href;
  const result=await new Promise(resolve=>{
   const channel=new MessageChannel(),t=setTimeout(()=>{channel.port1.close();resolve(false)},7000);
   channel.port1.onmessage=e=>{clearTimeout(t);channel.port1.close();resolve(e.data?.ok===true)};
   ready.active.postMessage({type:'CACHE_PROJECT',url:project},[channel.port2])
  });
  if(result){label.textContent='오프라인 준비 완료 · 이 사업 자료 저장됨';return true}
  // A previously visited project may be available while disconnected.
  const cache=await caches.open('korssd-v18-projects-v1');
  if(await cache.match(project)&&await cache.match(new URL('project.json',project).href)){label.textContent='오프라인 자료 사용 중 · 기존 저장본';return true}
  label.textContent='오프라인 준비 미완료 · 온라인에서 다시 열어 주세요';return false;
 }catch{label.textContent='오프라인 준비 실패 · 연결 후 재시도';return false}
}
