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
else{
 if(draft.assessment&&JSON.stringify(p.assessment)!==JSON.stringify(draft.project.assessment))p={...p,assessment:structuredClone(draft.project.assessment)};
 draft.project=structuredClone(p)
}
if(p.assessment)draft.assessment??={id:p.assessment.id,pre:{answers:{},submitted:null},post:{answers:{},submitted:null}};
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
function svgNode(tag,attrs={},value){
 const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(value!==undefined)el.textContent=value;return el
}
function drawRoute(d){
 const r=d.route,box=make('figure',undefined,'route-map');box.setAttribute('aria-label',r.title);
 box.append(make('h3','이동동선 지도'),make('p',r.title,'route-title'));
 const svg=svgNode('svg',{viewBox:'0 0 360 250',role:'group','aria-label':r.title+' · 북쪽이 위인 방문지 위치 개략도'});
 svg.append(svgNode('title',{},r.title),svgNode('desc',{},'방문지의 대략적인 상대 위치와 순서. 실제 길찾기나 축척을 표시하지 않습니다.'),svgNode('rect',{width:360,height:250,rx:12,fill:'#eff5f3'}));
 for(const x of [60,120,180,240,300])svg.append(svgNode('path',{d:'M '+x+' 0 V 250',stroke:'#d7e5e0','stroke-width':1,'stroke-dasharray':'2 5'}));
 for(const y of [50,100,150,200])svg.append(svgNode('path',{d:'M 0 '+y+' H 360',stroke:'#d7e5e0','stroke-width':1,'stroke-dasharray':'2 5'}));
 svg.append(svgNode('text',{x:12,y:18,fill:'#4e626a','font-size':11,'font-weight':700},'서 W'),svgNode('text',{x:350,y:242,fill:'#4e626a','font-size':11,'text-anchor':'end','font-weight':700},'동 E'));
 svg.append(svgNode('path',{d:'M 332 41 V 19 M 327 25 L 332 17 L 337 25',stroke:'#244c52','stroke-width':2,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'}),svgNode('text',{x:332,y:13,'text-anchor':'middle',fill:'#244c52','font-weight':700,'font-size':11},'N'));
 const defs=svgNode('defs'),marker=svgNode('marker',{id:'route-arrow-'+d.day,viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:5,markerHeight:5,orient:'auto-start-reverse'});marker.append(svgNode('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#16746e'}));defs.append(marker);svg.append(defs);
 for(let i=1;i<r.points.length;i++){
  const a=r.points[i-1],b=r.points[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<40)continue;
  const ux=dx/len,uy=dy/len,ax=a.x+ux*18,ay=a.y+uy*18,bx=b.x-ux*20,by=b.y-uy*20;
  svg.append(svgNode('path',{d:'M '+ax+' '+ay+' L '+bx+' '+by,stroke:'#16746e','stroke-width':3,fill:'none','stroke-dasharray':'6 4','stroke-linecap':'round','marker-end':'url(#route-arrow-'+d.day+')'}))
 }
 for(const [i,point] of r.points.entries()){
  const x=point.x,y=point.y,label=point.label;
  const node=point.unit?svgNode('a',{href:'#unit-'+point.unit,tabindex:0,class:'route-pin','aria-label':String(i+1)+'번 '+point.name+' 교육자료'}):svgNode('g');
  node.append(svgNode('circle',{cx:x,cy:y,r:22,fill:'transparent'}),svgNode('circle',{cx:x,cy:y,r:15,fill:'#153747',stroke:'#fff','stroke-width':2,class:'route-dot'}),svgNode('text',{x,y:y+5,fill:'#fff','text-anchor':'middle','font-size':14,'font-weight':800},String(i+1)));
  // Labels above northern markers and below others avoid covering incoming route arrowheads.
  const tx=Math.min(314,Math.max(46,x)),ty=y>=47&&y<80?y-23:Math.min(239,y+29);
  node.append(svgNode('text',{x:tx,y:ty,fill:'#153747','text-anchor':'middle','font-size':13,'font-weight':800,stroke:'#eff5f3','stroke-width':3,'paint-order':'stroke fill'},label));svg.append(node)
 }
 box.append(svg,make('figcaption','북쪽 ↑ · 방문 순서 개략도 · 축척 없음 · 점선은 실제 도로가 아님'),make('p','지도 번호 또는 아래 방문지명을 눌러 관련 학습자료로 이동하세요.','map-tip'));
 const list=make('ol',undefined,'route-stops');
 for(const [i,point] of r.points.entries()){
  const li=make('li'),badge=make('span',String(i+1),'route-number'),detail=make('div');badge.setAttribute('aria-hidden','true');li.append(badge,detail);
  if(point.unit){const a=make('a',point.name);a.href='#unit-'+point.unit;detail.append(a)}else detail.append(make('strong',point.name));detail.append(make('p',point.detail));list.append(li)
 }
 box.append(list,make('p',r.note,'route-note'));
 const sources=make('details',undefined,'route-sources');sources.append(make('summary','공식 위치·지도 자료'));const links=make('ul');for(const s of r.sources){const li=make('li');li.append(link(s.url,s.name+' ↗'));links.append(li)}sources.append(links);box.append(sources);return box
}
function drawStructure(){
 const svg=svgNode('svg',{viewBox:'0 0 360 190',role:'img','aria-label':'가케즈쿠리 개념도. 무대, 기둥, 기둥을 연결하는 가로 부재가 경사지 위의 공간을 지탱한다.'});
 svg.append(svgNode('rect',{width:360,height:190,rx:10,fill:'#f5f3ec'}),svgNode('path',{d:'M 0 80 L 360 170 L 360 190 L 0 190 Z',fill:'#cfdfc1'}),svgNode('path',{d:'M 0 80 L 360 170',stroke:'#718c59','stroke-width':2,fill:'none'}));
 const heights=[104,117,131,144,157],xs=[95,145,200,253,305];
 for(const [i,x] of xs.entries())svg.append(svgNode('rect',{x:x-4,y:49,width:8,height:heights[i]-49,fill:'#86563c',rx:1}));
 for(const y of [72,93,112,134]){const first=y===72?95:y===93?95:y===112?145:253;svg.append(svgNode('path',{d:'M '+first+' '+y+' H 305',stroke:'#a67449','stroke-width':5,fill:'none','stroke-linecap':'square'}))}
 svg.append(svgNode('rect',{x:65,y:39,width:264,height:13,rx:2,fill:'#263d46'}),svgNode('path',{d:'M 65 38 H 329',stroke:'#c28d50','stroke-width':5}));
 const points=[[310,35,1],[205,121,2],[269,92,3]];
 for(const [x,y,n] of points){svg.append(svgNode('circle',{cx:x,cy:y,r:12,fill:'#176e73',stroke:'#fff','stroke-width':2}),svgNode('text',{x,y:y+4,'text-anchor':'middle','font-size':12,'font-weight':800,fill:'#fff'},String(n)))}
 svg.append(svgNode('text',{x:15,y:176,'font-size':12,fill:'#4b613e','font-weight':700},'경사진 지형'));
 return svg
}
function renderVisual(v){
 const box=make('figure',undefined,'visual-card visual-'+v.kind);box.append(make('h3',v.title));
 const subjects=make('div',undefined,'subject-tags');for(const s of v.subjects)subjects.append(make('span',s));box.append(subjects);
 if(v.kind==='structure'){box.append(drawStructure(),make('figcaption','원리 이해를 위한 개념도 · 실제 건축 도면이나 부재 치수와 다름'))}
 const items=make('ol',undefined,'visual-items');
 for(const [i,x] of v.items.entries()){const li=make('li');if(v.kind==='structure')li.append(make('span',String(i+1),'visual-index'));li.append(make('strong',x.label),make('p',x.text));items.append(li)}
 box.append(items,make('p','생각 나누기 · '+v.question,'visual-question'));return box
}

const narrationPlayers=[];
function renderNarration(n){
 const box=make('div',undefined,'narration-card'),duration=Math.floor(n.seconds/60)+'분 '+String(n.seconds%60).padStart(2,'0')+'초';
 box.append(make('h3','🎧 이동 중 음성해설'),make('p',n.title+' · '+duration,'audio-title'),make('p','좌석에 앉아 들으세요. 인솔자의 안내가 있거나 이동·보행 중에는 재생을 멈추고 안전을 우선하세요.','hint'));
 const a=make('audio');a.src='../../media/audio/'+n.id+'.mp3';a.controls=true;a.preload='none';a.setAttribute('aria-label',n.title+' 음성해설');
 const play=make('button','해설 듣기','audio-toggle'),status=make('p','원고 기반 한국어 합성 음성 · 온라인에서 오프라인 자료 준비를 먼저 완료하세요.','audio-status');play.type='button';status.setAttribute('role','status');
 play.onclick=async()=>{if(!a.paused){a.pause();return}try{await a.play()}catch{status.textContent='재생을 시작하지 못했습니다. 아래 원고를 읽거나 온라인에서 다시 준비하세요.'}};
 a.addEventListener('play',()=>{for(const other of narrationPlayers)if(other!==a)other.pause();play.textContent='일시정지';status.textContent='재생 중 · 화면을 보지 않아도 됩니다.'});
 a.addEventListener('pause',()=>{play.textContent='해설 듣기';status.textContent='일시정지 · 이어 듣기 가능'});
 a.addEventListener('ended',()=>{play.textContent='다시 듣기';status.textContent='해설 끝 · 다음 학습은 안전하게 멈춘 뒤 진행하세요.'});
 a.addEventListener('error',()=>{status.textContent='음성파일을 읽지 못했습니다. 아래 원고는 계속 읽을 수 있습니다.'});
 narrationPlayers.push(a);
 const script=make('details',undefined,'narration-transcript');script.append(make('summary','음성해설 원고 전체 보기'));for(const para of n.transcript.split(/\n\s*\n/))script.append(make('p',para));
 box.append(play,a,status,script);return box
}
const diagnosisDomains={culture:'역사·문화유산',science:'자연·과학 탐구',safety:'안전·협력',citizenship:'세계시민성'};
function renderAssessment(){
 if(!p.assessment||!draft.assessment)return;
 const cfg=p.assessment,a=draft.assessment,questions=cfg.questions,total=questions.length;
 let pre=$('assessment-pre'),post=$('assessment-post');
 if(!pre){pre=make('section',undefined,'assessment-card');pre.id='assessment-pre';$('day-nav').before(pre)}
 if(!post){post=make('section',undefined,'assessment-card');post.id='assessment-post';$('lessons').after(post)}
 const paired=a.pre.submitted!==null&&a.post.submitted!==null;
 const statusLabel=phase=>a[phase].submitted!==null?'완료':Object.keys(a[phase].answers).length+' / '+total+' 응답';
 for(const [phase,box] of [['pre',pre],['post',post]]){
  const title=phase==='pre'?'사전 학습진단':'사후 학습진단 및 성장 확인',x=a[phase],completed=x.submitted!==null;
  box.replaceChildren(make('h2',title),make('p',phase==='pre'?'여행 및 본 학습 전에 답해 보세요. 이미 학습한 뒤 입력하면 최초 사전 측정이 아닌 기준 시점 기록입니다.':'여행과 학습을 마친 뒤 같은 문항에 다시 응답하세요. 두 시점의 이해 변화를 나란히 비교합니다.','hint'));
  if(phase==='post'&&a.pre.submitted===null){const go=make('a','사전 학습진단 먼저 완료');go.href='#assessment-pre';box.append(make('p','사전 진단을 제출하면 사후 진단이 열립니다.'),go);continue}
  const form=make('details',undefined,'assessment-form');form.open=!completed&&phase==='pre';const summary=make('summary',(phase==='pre'?'사전':'사후')+' · '+statusLabel(phase));form.append(summary);
  const info=make('p',completed?'제출 완료 · 비교 기준 보존을 위해 수정하지 않습니다.':'응답은 기기 안에 자동 저장됩니다. 정답과 비교 결과는 두 진단을 모두 제출한 뒤 표시합니다.','assessment-status');info.id='assessment-'+phase+'-status';info.setAttribute('role','status');
  const submit=make('button',phase==='pre'?'사전 진단 제출':'사후 진단 제출','assessment-submit');submit.type='button';submit.id='assessment-'+phase+'-submit';
  const update=()=>{const count=Object.keys(x.answers).length;summary.textContent=(phase==='pre'?'사전':'사후')+' · '+statusLabel(phase);submit.disabled=completed||count!==total};
  for(const [i,q] of questions.entries()){
   const field=make('fieldset'),legend=make('legend',(i+1)+'. '+q.prompt);field.append(legend,make('span',diagnosisDomains[q.domain],'diagnosis-domain'));field.disabled=completed;
   for(const [j,option] of q.options.entries()){
    const input=make('input'),label=make('label',undefined,'assessment-choice');input.type='radio';input.name='diagnosis-'+phase+'-'+q.id;input.id='assessment-'+phase+'-'+q.id+'-'+j;input.value=String(j);input.checked=x.answers[q.id]===j;
    input.onchange=()=>{x.answers[q.id]=j;update();save('진단').then(ok=>{info.textContent=ok?'응답 임시 저장 · '+Object.keys(x.answers).length+' / '+total:'저장 실패 · 기록 백업 후 다시 시도하세요.'})};
    label.append(input,document.createTextNode(option));field.append(label)
   }
   form.append(field)
  }
  submit.onclick=async()=>{if(x.submitted!==null||Object.keys(x.answers).length!==total)return;submit.disabled=true;for(const f of form.querySelectorAll('fieldset'))f.disabled=true;x.submitted=Math.max(Date.now(),phase==='post'?a.pre.submitted:0);if(await save('진단 제출')){renderAssessment();if(phase==='post')$('assessment-results')?.scrollIntoView({block:'start'})}else{x.submitted=null;for(const f of form.querySelectorAll('fieldset'))f.disabled=false;update();info.textContent='제출 저장 실패 · 입력 기록을 백업한 뒤 다시 시도하세요.'}};
  form.append(info,submit);update();box.append(form);
 }
 if(paired){
  const result=make('div',undefined,'assessment-result');result.id='assessment-results';result.append(make('h3','나의 학습성과 비교'));
  const correct=(phase,qs)=>qs.filter(q=>a[phase].answers[q.id]===q.correct).length,percentage=(n,m)=>Math.round(n*100/m);
  const n1=correct('pre',questions),n2=correct('post',questions),v1=percentage(n1,total),v2=percentage(n2,total),delta=v2-v1;
  const overall=make('div',undefined,'assessment-overall');overall.append(make('strong',v1+'점 → '+v2+'점'),make('p','변화 '+(delta>0?'+':'')+delta+'%p · 사전 '+n1+'/'+total+' · 사후 '+n2+'/'+total));result.append(overall);
  for(const [phase,n] of [['pre',n1],['post',n2]]){const row=make('div',undefined,'assessment-bar'),bar=make('progress');bar.max=total;bar.value=n;bar.setAttribute('aria-label',phase==='pre'?'사전 정답 수':'사후 정답 수');row.append(make('span',phase==='pre'?'사전':'사후'),bar,make('strong',n+'/'+total));result.append(row)}
  const table=make('table',undefined,'assessment-table'),thead=make('thead'),tr=make('tr');for(const c of ['교육 영역','사전','사후','변화'])tr.append(make('th',c));thead.append(tr);table.append(thead);
  const tbody=make('tbody');for(const [key,name] of Object.entries(diagnosisDomains)){const qs=questions.filter(q=>q.domain===key);if(!qs.length)continue;const x1=correct('pre',qs),x2=correct('post',qs),d=percentage(x2,qs.length)-percentage(x1,qs.length);const row=make('tr');for(const c of [name,x1+'/'+qs.length,x2+'/'+qs.length,(d>0?'+':'')+d+'%p'])row.append(make('td',c));tbody.append(row)}table.append(tbody);result.append(table);
  result.append(make('p','동일 문항의 개인 비교입니다. 반복 응답 효과가 있을 수 있으므로 집단 교육 효과 또는 여행만의 인과 효과를 뜻하지 않습니다. 성찰 기록과 함께 활용하세요.','hint'));
  const review=make('details',undefined,'assessment-review');review.append(make('summary','문항별 정답과 해설 '+total+'개'));
  for(const q of questions){const item=make('div',undefined,'fact-card');item.append(make('strong',q.prompt),make('p','정답 · '+q.options[q.correct]),make('p',q.explanation));const anchor=make('a','관련 학습 다시 보기');anchor.href='#unit-'+q.unit;item.append(anchor);review.append(item)}result.append(review);post.append(result)
 }
 const nav=$('overview');if(nav&&!$('assessment-links')){const links=make('div',undefined,'assessment-links');links.id='assessment-links';for(const [phase,label] of [['pre','사전 학습진단'],['post','사후 진단·비교']]){const link=make('a',label);link.href='#assessment-'+phase;links.append(link)}nav.append(links)}
}

function renderLearning(l){
 const u=l.learning,box=make('div',undefined,'learning-panel');box.append(make('h3','이것만은 알고 가자'));
 if(u.visual)box.append(renderVisual(u.visual));
 for(const f of u.facts){const item=make('div',undefined,'fact-card');item.append(make('strong',f.title),make('p',f.text));box.append(item)}
 const compare=make('div',undefined,'myth-fact');compare.append(make('h3','오해 vs 사실'),make('p','오해 · '+u.misconception.myth,'myth'),make('p','사실 · '+u.misconception.fact,'fact'));box.append(compare);
 const sources=make('details');sources.className='source-notes';sources.append(make('summary','공식 학습 출처 '+u.sources.length+'개'));const ul=make('ul');for(const x of u.sources){const li=make('li');li.append(link(x.url,x.name+' ↗'));ul.append(li)}sources.append(ul);box.append(sources);
 box.append(renderQuiz(l));
 const observe=make('div',undefined,'observe');observe.append(make('h3','현장 관찰 체크'),make('p','안전하게 멈춘 장소에서 조원과 관찰하세요. 현장 확인이 어려우면 사진과 설명을 이용해도 됩니다.','hint'));
 const ol=make('ol');for(const v of u.observations)ol.append(make('li',v));observe.append(ol);box.append(observe);return box
}
if(p.days&&$('overview')){
 $('overview').hidden=false;$('day-nav').hidden=false;
 const all=[{day:0,title:'출발 전 | 사전학습',focus:'여행 준비와 탐구 질문',safety:''},...p.days];
 for(const d of all){
  const group=make('div');group.id='day-'+d.day;const head=make('div',undefined,'day-head');head.append(make('h2',d.day===0?d.title:d.day+'일차 · '+d.title),make('p',d.focus));
  if(d.safety)head.append(make('p','안전 포인트 · '+d.safety,'safety'));
  if(d.route)head.append(drawRoute(d));
  if(d.narration)head.append(renderNarration(d.narration));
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
progress();updateQuizSummaries();renderAssessment();
if(groups.size){
 let frame=false;
 const markDay=day=>{for(const a of $('day-nav').querySelectorAll('a'))a.setAttribute('aria-current',a.hash==='#day-'+day?'location':'false')};
 const fromHash=()=>{const target=document.getElementById(location.hash.slice(1)),day=target?.closest('[id^=day-]');if(day)markDay(Number(day.id.slice(4)))};
 const fromScroll=()=>{if(frame)return;frame=true;requestAnimationFrame(()=>{frame=false;let current=0;const threshold=$('day-nav').getBoundingClientRect().bottom+28;for(const [day,g] of groups)if(g.getBoundingClientRect().top<=threshold)current=day;markDay(current)})};
 window.addEventListener('hashchange',fromHash);window.addEventListener('scroll',fromScroll,{passive:true});fromHash();
}
if(/^#(?:day-[0-9]+|unit-[a-z0-9-]+|assessment-(?:pre|post|results))$/.test(location.hash))requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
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
window.addEventListener('online',()=>{reconnect();refreshOffline()});window.addEventListener('offline',()=>{online=false;modeLabel();refreshOffline()});$('retry-sync').onclick=reconnect;
if(draft.rows.local&&draft.answered)surveyLocal('기기 내 응답 저장 성공 · '+dateText(draft.answered));
if(draft.sync?.pending)surveyState(draft.sync.pending.conflict?'서버 충돌 · 코드 재확인 필요':draft.sync.pending.needsInvite?'미전송 · 코드 재입력 필요':'동기화 대기 · 연결 복구 후 재시도');
else if(draft.rows.local)surveyState(server&&draft.sync?.revision>0?'기기 기록상 이전 서버 저장 완료':'기기 내 응답 저장 성공 · 서버 미전송');
else updateRetry();
let offlineCheck=null;
function refreshOffline(){if(!offlineCheck)offlineCheck=prepareOffline($('offline-state')).finally(()=>{offlineCheck=null});return offlineCheck}
setInterval(sync,5000);sync();refreshOffline();
