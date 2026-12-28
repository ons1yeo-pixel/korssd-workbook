import {getOrCreate,updateBook,downloadJSON,readVault} from './storage.mjs';
import {probeMode,prepareOffline} from './offline-client.mjs';
const $=id=>document.getElementById(id),msg=t=>$('status').textContent=t;
const p=await fetch('project.json').then(r=>{if(!r.ok)throw Error('사업정보 불러오기 실패');return r.json()});
let {server,secure,known,online}=await probeMode();
$('title').textContent='KORSSD V1.8 · '+p.title;
function modeLabel(){$('mode').textContent=server?(online?'로컬 서버 실증':'오프라인 · 저장 및 재연결 대기'):(known?'정적 시연 · 기기 내 저장만':'서버 상태 미확인 · 온라인 확인 필요')}
modeLabel();
if(p.period||p.objective||p.meeting||p.safety||p.schedule?.length){
 $('project-details').hidden=false;$('project-meta').textContent=[p.year,p.period,p.participants+(p.unit==='family'?'가족':'명')].filter(Boolean).join(' · ');
 $('project-objective').textContent=p.objective||'';$('project-meeting').textContent=p.meeting||'';$('project-safety').textContent=p.safety||'';
 for(const item of p.schedule||[]){const li=document.createElement('li');li.textContent=item.time+' · '+item.activity;$('project-schedule').append(li)}
}
let book,draft;
try{({book}=await getOrCreate(p.id,p));draft=structuredClone(book.record)}catch(e){msg('읽기 실패 · 원본 보호 · '+e.message);throw e}
let scheduled=Promise.resolve(),blocked=false;
const dateText=t=>new Date(t).toLocaleString();
// A previously cached pre-v6 HTML may briefly coexist with a newer shell.
if(!$('survey-local')){const el=document.createElement('p');el.id='survey-local';el.setAttribute('role','status');$('response').before(el)}
function surveyLocal(t){$('survey-local').textContent=t}
function surveyState(t){$('response').textContent=t;updateRetry()}
function updateRetry(){$('retry-sync').hidden=!(server&&draft.sync?.pending&&!draft.sync.pending.conflict&&!draft.sync.pending.needsInvite)}
if(draft.saved)msg('기기 내 학습 기록 불러옴 · '+dateText(draft.saved));
function save(label='자동',target='learning'){
 const report=target==='learning'?msg:surveyLocal;
 const task=async()=>{
  if(blocked){report('저장 실패 · 다른 탭에서 기록 변경. 현재 입력 백업 후 새로고침');return false;}
  try{const staged=structuredClone(draft);if(target==='learning')staged.saved=Date.now();book=await updateBook(book.id,book.revision,staged);if(target==='learning')draft.saved=staged.saved;if(target==='learning')msg(label+' 저장 성공 · '+dateText(staged.saved));return true}
  catch(e){if(e.message==='CONFLICT')blocked=true;report('저장 실패 · '+(blocked?'다른 탭에서 기록 변경. 현재 입력 백업 후 새로고침':'다른 기록은 유지됨')+' · '+e.message);return false}
 };
 scheduled=scheduled.then(task,task);return scheduled;
}
p.lessons.forEach((l,i)=>{const sec=document.createElement('section'),h=document.createElement('h2'),q=document.createElement('p'),a=document.createElement('textarea'),c=document.createElement('input');h.textContent=l.title==='성찰'?'활동별 성찰':l.title;q.textContent=l.question;a.value=draft.notes[i];a.oninput=()=>{draft.notes[i]=a.value;save()};c.type='checkbox';c.checked=draft.done[i];c.onchange=()=>{draft.done[i]=c.checked;save()};const body=document.createElement('p');body.textContent=l.body||'';sec.append(h,body,q,a,c,' 학습 완료');$('lessons').append(sec)});
$('reflection').value=draft.reflection;$('reflection').oninput=e=>{draft.reflection=e.target.value;save()};$('save').onclick=()=>save('수동');
if(draft.rows.local){$('score').value=draft.rows.local.score;$('team').value=draft.rows.local.team}
$('invite-wrap').hidden=!secure;
if(secure){$('team').disabled=true;if(draft.sync?.pending?.invite)$('invite').value=draft.sync.pending.invite}
let verifiedInvite=null;
const fingerprint=async code=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))),b=>b.toString(16).padStart(2,'0')).join('');
$('invite').oninput=()=>{verifiedInvite=null;$('invite-info').textContent='코드 확인이 필요합니다'};
$('prepare-invite').onclick=async()=>{
 try{
  const invite=$('invite').value.trim();if(!/^[A-Za-z0-9_-]{24,40}$/.test(invite))throw Error('코드 형식');
  const hash=await fingerprint(invite);let info;
  try{
   const r=await postWithTimeout('../../api/invite-status',{project:p.id,invite});
   if(!r.ok){$('invite-info').textContent='코드가 유효하지 않습니다';verifiedInvite=null;return}
   info=await r.json();online=true;
  }catch{
   // Offline re-entry is only possible after this same project/code was verified online.
   const prior=draft.sync?.confirmed;if(!prior||prior.hash!==hash)throw Error('최초 코드는 온라인 확인 필요');
   info={revision:prior.revision,team:prior.team};online=false;
  }
  modeLabel();
  if(info.revision>0&&!confirm('이 코드의 기존 응답을 수정하시겠습니까?'))return;
  draft.sync??={device:crypto.randomUUID(),revision:0,pending:null};
  draft.sync.confirmed={hash,revision:info.revision,team:info.team};
  if(draft.sync.pending?.needsInvite){
   if(draft.sync.pending.inviteHash!==hash)throw Error('보관 코드 불일치');
   draft.sync.pending.invite=invite;delete draft.sync.pending.needsInvite;
  }
  if(!await save('코드 확인','survey'))throw Error('기기 저장 실패');
  verifiedInvite={invite,hash,revision:info.revision,team:info.team};$('team').value=String(info.team);$('invite-info').textContent='코드 확인 완료 · '+info.team+'팀'+(online?'':' · 오프라인 확인, 서버 승인 대기');
  updateRetry();sync()
 }catch(e){verifiedInvite=null;$('invite-info').textContent='코드 확인 실패 · '+e.message}
};
let busy=false;
async function postWithTimeout(url,payload){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{return await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal})}finally{clearTimeout(timer)}
}
async function sync(){
 await scheduled;if(!server||busy||blocked||!draft.sync?.pending||draft.sync.pending.conflict||(secure&&!draft.sync.pending.invite))return;busy=true;
 const sent=structuredClone(draft.sync.pending);
 try{
  const r=await postWithTimeout('../../api/response',secure?{project:sent.project,invite:sent.invite,score:sent.score,revision:sent.revision}:sent);
  if(r.status===409){verifiedInvite=null;draft.sync.pending.conflict=true;await save('충돌 보존','survey');surveyState('서버 충돌 · 기존 응답 유지. 코드를 다시 확인 후 수정하세요');return}
  if(!r.ok)throw Error('HTTP '+r.status);
  online=true;modeLabel();
  if(JSON.stringify(draft.sync.pending)===JSON.stringify(sent)){draft.sync.pending=null;if(secure&&draft.sync.confirmed?.hash===sent.inviteHash)draft.sync.confirmed.revision=sent.revision;if(await save('동기화','survey')){if(secure&&verifiedInvite?.invite===sent.invite)verifiedInvite.revision=sent.revision;surveyState('서버 저장 성공')}else{draft.sync.pending=sent;surveyState('서버 응답 수신 · 기기 확인 기록 저장 실패. 백업 후 다시 시도')}}
 }catch{surveyState('동기화 대기 · 연결 복구 후 재시도')}finally{busy=false}
}
$('submit').onclick=async()=>{
 const score=Number($('score').value),team=Number($('team').value);
 if(![1,2,3,4,5].includes(score)||![1,2,3].includes(team))return;
 if(!known){$('response').textContent='서버 상태 미확인 · 온라인 확인 후 제출하세요';return}
 if(secure&&busy){$('response').textContent='전송 중 · 완료 후 수정하세요';return}
 if(secure&&(!verifiedInvite||verifiedInvite.invite!==$('invite').value.trim())){$('response').textContent='먼저 익명 응답코드를 확인하세요';return}
 draft.rows.local={score,team};draft.answered=Date.now();
 if(server){draft.sync??={device:crypto.randomUUID(),revision:0,pending:null};draft.sync.revision=secure?verifiedInvite.revision+1:draft.sync.revision+1;draft.sync.pending={project:p.id,device:draft.sync.device,score,team,revision:draft.sync.revision};if(secure){draft.sync.pending.invite=verifiedInvite.invite;draft.sync.pending.inviteHash=verifiedInvite.hash}}
 if(await save('응답','survey')){surveyLocal('기기 내 응답 저장 성공 · '+dateText(draft.answered));surveyState(server?'동기화 대기':'기기 내 응답 저장 성공 · 서버 미전송');sync()}else surveyState('기기 저장 실패 · 입력 백업 후 다시 시도')
};
$('backup').onclick=()=>downloadJSON('KORSSD-current-draft.json',{version:18,revision:0,books:{[book.id]:{...book,record:draft}},imported:[]});
async function reconnect(){
 const m=await probeMode();server=m.server;secure=m.secure;known=m.known;online=m.online;modeLabel();$('invite-wrap').hidden=!secure;$('team').disabled=secure;updateRetry();sync()
}
window.addEventListener('online',reconnect);window.addEventListener('offline',()=>{online=false;modeLabel()});$('retry-sync').onclick=reconnect;
if(draft.rows.local&&draft.answered)surveyLocal('기기 내 응답 저장 성공 · '+dateText(draft.answered));
if(draft.sync?.pending)surveyState(draft.sync.pending.conflict?'서버 충돌 · 코드 재확인 필요':draft.sync.pending.needsInvite?'미전송 · 코드 재입력 필요':'동기화 대기 · 연결 복구 후 재시도');
else if(draft.rows.local)surveyState(server&&draft.sync?.revision>0?'기기 기록상 이전 서버 저장 완료':'기기 내 응답 저장 성공 · 서버 미전송');
else updateRetry();
setInterval(sync,5000);sync();prepareOffline($('offline-state'));
