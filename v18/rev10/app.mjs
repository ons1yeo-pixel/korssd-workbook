import {getOrCreate,updateBook,downloadJSON,readVault} from './storage.mjs';
import {probeMode,prepareOffline} from './offline-client.mjs';
const $=id=>document.getElementById(id),msg=t=>$('status').textContent=t;
let p=await fetch('project.json').then(r=>{if(!r.ok)throw Error('사업정보 불러오기 실패');return r.json()});
let {server,secure,known,online}=await probeMode();
$('title').textContent='KORSSD V1.8 · '+p.title;
function modeLabel(){$('mode').textContent=server?(online?'로컬 서버 실증':'오프라인 · 저장 및 재연결 대기'):(known?'정적 시연 · 기기 내 저장만':'서버 상태 미확인 · 온라인 확인 필요')}
modeLabel();
if(p.period||p.objective||p.meeting||p.safety||p.schedule?.length){
 $('project-details').hidden=false;$('project-meta').textContent=[p.year,p.period,p.participants+(p.unit==='family'?'가족':'명')].filter(Boolean).join(' · ');
 $('project-objective').textContent=p.objective||'';$('project-meeting').textContent=p.meeting||'';$('project-safety').textContent=p.safety||'';if(p.days&&$('project-schedule-heading')){$('project-schedule-heading').hidden=true;$('project-schedule').hidden=true}
 for(const item of (p.days?[]:p.schedule)||[]){const li=document.createElement('li');li.textContent=item.time+' · '+item.activity;$('project-schedule').append(li)}
}
let book,draft;
try{({book}=await getOrCreate(p.id,p));draft=structuredClone(book.record)}catch(e){msg('읽기 실패 · 원본 보호 · '+e.message);throw e}
// Do not assign prior answers to different lessons when a published definition changes.
if(book.record.project.lessons.length!==p.lessons.length||book.record.project.lessons.some((l,i)=>(l.id||l.title)!==(p.lessons[i].id||p.lessons[i].title))){
 msg('사업 활동 구성이 변경되었습니다. 기존 기록은 보관함에서 안전하게 백업하세요.');$('save').disabled=true;$('submit').disabled=true;throw Error('project revision mismatch')
}
// Preserve original primary answers and stable extra question IDs on additive updates.
draft.answers??={};draft.quiz_answers??={};
const questionKeys=cfg=>new Set(cfg.lessons.flatMap(l=>(l.extra_questions||[]).map(q=>l.id+':'+q.id)));
const quizKeys=cfg=>new Map(cfg.lessons.flatMap(l=>(l.learning?.quiz||[]).map(q=>[l.id+':'+q.id,q.options.length])));
if(Object.keys(draft.answers).some(k=>!questionKeys(p).has(k))||Object.entries(draft.quiz_answers).some(([k,v])=>!quizKeys(p).has(k)||v>=quizKeys(p).get(k)))p=structuredClone(draft.project);
else draft.project=structuredClone(p);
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
const phases={prepare:'사전학습',experience:'경험·현장탐구',reflect:'성찰',insight:'통찰',growth:'성장·실천'};
const make=(tag,content,cls)=>{const el=document.createElement(tag);if(content!==undefined)el.textContent=content;if(cls)el.className=cls;return el};
function link(url,label){
 try{const u=new URL(url);if(u.protocol!=='https:')return make('span',label);const a=make('a',label);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a}catch{return make('span',label)}
}
const media=p.lessons.some(l=>l.photo)?await fetch('../../media/catalog.json').then(r=>r.ok?r.json():{}).catch(()=>({})):{};
function progress(){if(!$('progress'))return;const n=draft.done.filter(Boolean).length;$('progress').max=p.lessons.length;$('progress').value=n;$('progress-label').textContent=n+' / '+p.lessons.length+' 활동 완료 · '+Math.round(100*n/p.lessons.length)+'%'}
const groups=new Map(),quizSummaries=new Map();
function updateQuizSummaries(){
 for(const [day,el] of quizSummaries){const questions=p.lessons.filter(l=>l.day===day).flatMap(l=>(l.learning?.quiz||[]).map(q=>({key:l.id+':'+q.id,correct:q.correct}))),answered=questions.filter(q=>Object.hasOwn(draft.quiz_answers,q.key)),correct=answered.filter(q=>draft.quiz_answers[q.key]===q.correct);
 el.textContent='핵심 퀴즈 '+answered.length+' / '+questions.length+'문항 확인 · 현재 정답 '+correct.length+'개 · 기기 내 기록만'}
}
function renderQuiz(l){
 const c=make('div',undefined,'quiz-block');c.append(make('h3','핵심 확인 퀴즈 · '+l.learning.quiz.length+'문항'),make('p','원하는 답을 누르고 해설을 확인하세요. 다시 선택할 수 있는 학습용 문항입니다.','hint'));
 for(const [i,q] of l.learning.quiz.entries()){
  const key=l.id+':'+q.id,fieldset=make('fieldset'),legend=make('legend',(i+1)+'. '+q.prompt),feedback=make('p',undefined,'quiz-feedback'),buttons=[];feedback.setAttribute('role','status');feedback.id='quiz-feedback-'+l.id+'-'+q.id;
  fieldset.append(legend);
  const show=()=>{
   const value=draft.quiz_answers[key];
   for(const [j,b] of buttons.entries()){b.setAttribute('aria-pressed',String(value===j));b.classList.toggle('chosen',value===j);b.classList.toggle('correct',value===j&&j===q.correct)}
   if(value===undefined){feedback.textContent='답을 선택하세요.';feedback.className='quiz-feedback';return}
   feedback.textContent=(value===q.correct?'정답입니다. ':'다시 생각해 보세요. 정답은 '+(q.correct+1)+'번입니다. ')+q.explanation;feedback.className='quiz-feedback '+(value===q.correct?'right':'retry');
  };
  for(const [j,option] of q.options.entries()){const button=make('button',(j+1)+'. '+option,'quiz-choice');button.type='button';button.id='quiz-'+l.id+'-'+q.id+'-'+j;button.setAttribute('aria-describedby',feedback.id);button.onclick=()=>{draft.quiz_answers[key]=j;show();updateQuizSummaries();save('퀴즈')};buttons.push(button);fieldset.append(button)}
  fieldset.append(feedback);show();c.append(fieldset)
 }
 return c
}
function renderLearning(l){
 const u=l.learning,box=make('div',undefined,'learning-panel');box.append(make('h3','이것만은 알고 가자'));
 for(const f of u.facts){const item=make('div',undefined,'fact-card');item.append(make('strong',f.title),make('p',f.text));box.append(item)}
 const compare=make('div',undefined,'myth-fact');compare.append(make('h3','오해 vs 사실'),make('p','오해 · '+u.misconception.myth,'myth'),make('p','사실 · '+u.misconception.fact,'fact'));box.append(compare);
 const sources=make('details');sources.className='source-notes';sources.append(make('summary','공식 학습 출처 '+u.sources.length+'개'));const ul=make('ul');for(const x of u.sources){const li=make('li');li.append(link(x.url,x.name+' ↗'));ul.append(li)}sources.append(ul);box.append(sources);
 box.append(renderQuiz(l));
 const observe=make('div',undefined,'observe');observe.append(make('h3','현장 관찰 체크'),make('p','안전하게 멈춘 장소에서 조원과 관찰하세요. 현장 확인이 어려우면 사진과 설명을 이용해도 됩니다.','hint'));
 const ol=make('ol');for(const v of u.observations)ol.append(make('li',v));observe.append(ol);box.append(observe);return box
}
if(p.days&&$('overview')){
 $('overview').hidden=false;
 const all=[{day:0,title:'출발 전 | 사전학습',focus:'여행 준비와 탐구 질문',safety:''},...p.days];
 for(const d of all){
  const group=make('div');group.id='day-'+d.day;const head=make('div',undefined,'day-head');head.append(make('h2',d.day===0?d.title:d.day+'일차 · '+d.title),make('p',d.focus));
  if(d.safety)head.append(make('p','안전 포인트 · '+d.safety,'safety'));
  const rows=(p.schedule||[]).filter(x=>x.day===d.day);
  if(rows.length){const ul=make('ul');for(const row of rows){const li=make('li');li.append(make('strong',row.time+' · '),document.createTextNode(row.activity));ul.append(li)}head.append(ul)}
  const rich=p.lessons.filter(l=>l.day===d.day&&l.learning);
  if(rich.length){
   const roadmap=make('div',undefined,'day-roadmap');roadmap.append(make('h3','오늘의 교육 여정'),make('p','추천 분량 '+rich.reduce((a,l)=>a+l.learning.minutes,0)+'분 · 이동·휴식 중 나누어 학습 · 이동 중 무리한 입력 금지'));
   const routes=make('ol');for(const l of rich){const li=make('li'),a=make('a',l.title+' · '+l.learning.minutes+'분');a.href='#unit-'+l.id;li.append(a);routes.append(li)}roadmap.append(routes);const qp=make('p',undefined,'quiz-summary');quizSummaries.set(d.day,qp);roadmap.append(qp);head.append(roadmap)
  }
  group.append(head);$('lessons').append(group);groups.set(d.day,group);
  const a=make('a',d.day===0?'출발 전':d.day+'일차');a.href='#day-'+d.day;a.setAttribute('aria-current',d.day===0?'location':'false');a.onclick=()=>{for(const other of $('day-nav').querySelectorAll('a'))other.setAttribute('aria-current',other===a?'location':'false')};$('day-nav').append(a)
 }
 progress();
}
p.lessons.forEach((l,i)=>{
 const sec=make('section',undefined,'lesson-card'),h=make('h2',l.title==='성찰'?'활동별 성찰':l.title),q=make('label',l.question),a=make('textarea'),c=make('input');
 if(l.phase)sec.append(make('span',phases[l.phase]||'학습','badge'));
 if(l.id)sec.id='unit-'+l.id;
 sec.append(h);
 if(l.learning){const banner=make('div',undefined,'lesson-lead');banner.append(make('strong','핵심 질문 · 약 '+l.learning.minutes+'분'),make('p',l.learning.lead));sec.append(banner)}
 const credit=media[l.photo];if(credit&&/^[a-z0-9-]+$/.test(l.photo)){
  const fig=make('figure'),img=make('img');img.src='../../media/'+l.photo+'.jpg';img.alt=credit.alt;img.loading='lazy';img.decoding='async';
  const cap=make('figcaption');cap.append(link(credit.page,credit.title.replace(/^File:/,'')),' · '+credit.artist+' · ',link(credit.license_url,credit.license),' · '+credit.changes);fig.append(img);if(l.learning?.caption)fig.append(make('p',l.learning.caption,'photo-guide'));fig.append(cap);sec.append(fig)
 }
 if(l.learning){sec.append(renderLearning(l));const background=make('details');background.append(make('summary','배경 이야기 더 읽기'),make('p',l.body||''));sec.append(background)}else sec.append(make('p',l.body||''));
 if(l.mission)sec.append(make('p','현장 미션 · '+l.mission,'mission'));
 if(l.source){const source=make('p',undefined,'hint');source.append(link(l.source,'공식 학습 출처 ↗'));sec.append(source)}
 a.id='activity-note-'+i;a.setAttribute('aria-label',l.title+' 기록');a.value=draft.notes[i];a.placeholder='관찰한 사실과 나의 생각을 기록해 보세요.';a.oninput=()=>{draft.notes[i]=a.value;save()};
 q.htmlFor=a.id;c.type='checkbox';c.id='activity-done-'+i;c.checked=draft.done[i];c.onchange=()=>{draft.done[i]=c.checked;progress();save()};const check=make('label');check.append(c,' 학습 완료');
 if(l.learning)q.textContent='필수 기록 · '+l.question;
 sec.append(q,a);
 const extraBox=l.learning?make('details',undefined,'optional-questions'):sec;
 if(l.learning){extraBox.append(make('summary','선택 심화활동 · '+(l.extra_questions||[]).length+'문항'));sec.append(extraBox)}
 for(const [j,extra] of (l.extra_questions||[]).entries()){
  const key=l.id+':'+extra.id,el=make('textarea'),label=make('label',(j===0?'심화 탐구 · ':'실천·확장 · ')+extra.prompt);
  el.id='extra-note-'+i+'-'+j;el.className='extra-answer';el.maxLength=5000;el.value=draft.answers[key]||'';label.htmlFor=el.id;el.oninput=()=>{draft.answers[key]=el.value;save()};extraBox.append(label,el)
 }
 sec.append(check);(groups.get(l.day)||$('lessons')).append(sec)
});
progress();updateQuizSummaries();
if(/^#(?:day-[0-9]+|unit-[a-z0-9-]+)$/.test(location.hash))requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
$('reflection').value=draft.reflection;$('reflection').oninput=e=>{draft.reflection=e.target.value;save()};$('save').onclick=()=>save('수동');
const outcomeLabels={learning:'교육 내용 이해',safety:'안전수칙 실천',cooperation:'협력과 배려',citizenship:'세계시민성 성장'};
const outcomeKeys=Object.keys(outcomeLabels);
function showOutcomeInputs(){
 if(!$('outcome-fields')){const o=make('div');o.id='outcome-fields';$('submit').before(o)}
 const box=$('outcome-fields');box.replaceChildren(make('h3','교육성과 자기평가 (선택)'),make('p','1점 매우 낮음 ~ 5점 매우 높음. 네 항목 모두 응답하거나 미응답으로 둘 수 있습니다. 기존 서버 응답 수정 시 새 점수를 입력하지 않으면 이전 교육성과 응답이 유지됩니다. 학습자 자유서술은 이 기기에만 저장됩니다.','hint'));
 for(const key of outcomeKeys){const label=make('label',outcomeLabels[key]),select=make('select');select.id='outcome-'+key;label.htmlFor=select.id;const blank=make('option','미응답');blank.value='';select.append(blank);for(let n=1;n<=5;n++){const op=make('option',String(n)+'점');op.value=String(n);select.append(op)}box.append(label,select)}
}
function fillOutcomes(o){for(const key of outcomeKeys)$('outcome-'+key).value=o?.[key]??''}
showOutcomeInputs();
if(draft.rows.local){$('score').value=draft.rows.local.score;$('team').value=draft.rows.local.team;fillOutcomes(draft.rows.local.outcomes)}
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
   info={revision:prior.revision,team:prior.team,outcomes:prior.outcomes};online=false;
  }
  modeLabel();
  if(info.revision>0&&!confirm('이 코드의 기존 응답을 수정하시겠습니까?'))return;
  draft.sync??={device:crypto.randomUUID(),revision:0,pending:null};
  draft.sync.confirmed={hash,revision:info.revision,team:info.team,...(info.outcomes?{outcomes:info.outcomes}:{})};
  if(draft.sync.pending?.needsInvite){
   if(draft.sync.pending.inviteHash!==hash)throw Error('보관 코드 불일치');
   draft.sync.pending.invite=invite;delete draft.sync.pending.needsInvite;
  }
  if(!await save('코드 확인','survey'))throw Error('기기 저장 실패');
  verifiedInvite={invite,hash,revision:info.revision,team:info.team,outcomes:info.outcomes};$('team').value=String(info.team);if(!draft.sync.pending)fillOutcomes(info.outcomes);$('invite-info').textContent='코드 확인 완료 · '+info.team+'팀'+(online?'':' · 오프라인 확인, 서버 승인 대기');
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
  const r=await postWithTimeout('../../api/response',secure?{project:sent.project,invite:sent.invite,score:sent.score,revision:sent.revision,...(sent.outcomes?{outcomes:sent.outcomes}:{})}:Object.fromEntries(Object.entries(sent).filter(([k])=>k!=='outcomes')));
  if(r.status===409){verifiedInvite=null;draft.sync.pending.conflict=true;await save('충돌 보존','survey');surveyState('서버 충돌 · 기존 응답 유지. 코드를 다시 확인 후 수정하세요');return}
  if(!r.ok)throw Error('HTTP '+r.status);
  online=true;modeLabel();
  if(JSON.stringify(draft.sync.pending)===JSON.stringify(sent)){draft.sync.pending=null;if(secure&&draft.sync.confirmed?.hash===sent.inviteHash){draft.sync.confirmed.revision=sent.revision;if(sent.outcomes)draft.sync.confirmed.outcomes=sent.outcomes;}if(await save('동기화','survey')){if(secure&&verifiedInvite?.invite===sent.invite){verifiedInvite.revision=sent.revision;if(sent.outcomes)verifiedInvite.outcomes=sent.outcomes;}surveyState('서버 저장 성공')}else{draft.sync.pending=sent;surveyState('서버 응답 수신 · 기기 확인 기록 저장 실패. 백업 후 다시 시도')}}
 }catch{surveyState('동기화 대기 · 연결 복구 후 재시도')}finally{busy=false}
}
$('submit').onclick=async()=>{
 const score=Number($('score').value),team=Number($('team').value);
 if(![1,2,3,4,5].includes(score)||![1,2,3].includes(team))return;
 if(!known){$('response').textContent='서버 상태 미확인 · 온라인 확인 후 제출하세요';return}
 if(secure&&busy){$('response').textContent='전송 중 · 완료 후 수정하세요';return}
 if(secure&&(!verifiedInvite||verifiedInvite.invite!==$('invite').value.trim())){$('response').textContent='먼저 익명 응답코드를 확인하세요';return}
 const chosen=outcomeKeys.map(k=>$('outcome-'+k).value);
 if(chosen.some(Boolean)&&!chosen.every(Boolean)){surveyState('교육성과 4개 항목 모두 선택하거나 모두 미응답으로 두세요');return}
 const outcomes=chosen.every(Boolean)?Object.fromEntries(outcomeKeys.map((k,i)=>[k,Number(chosen[i])])):(secure?verifiedInvite.outcomes:null);if(outcomes)fillOutcomes(outcomes);
 draft.rows.local={score,team,...(outcomes?{outcomes}:{})};draft.answered=Date.now();
 if(server){draft.sync??={device:crypto.randomUUID(),revision:0,pending:null};draft.sync.revision=secure?verifiedInvite.revision+1:draft.sync.revision+1;draft.sync.pending={project:p.id,device:draft.sync.device,score,team,revision:draft.sync.revision};if(secure){draft.sync.pending.invite=verifiedInvite.invite;draft.sync.pending.inviteHash=verifiedInvite.hash;if(outcomes)draft.sync.pending.outcomes=outcomes}}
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
