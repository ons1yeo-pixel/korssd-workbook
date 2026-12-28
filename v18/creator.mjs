import {downloadJSON} from './rev13/storage.mjs';
import {setupAuth,authHeaders,localMode} from './auth-ui.mjs';
const $=id=>document.getElementById(id),status=t=>$('status').textContent=t;
let lessonExtras=[],dayOverview=null,assessmentOverview=null;
function addLesson(data={}){
 const i=lessonExtras.length,{title,body,question,...extra}=data;lessonExtras.push(extra);
 const field=document.createElement('div');field.className='lesson';
 const h=document.createElement('h3');h.textContent=extra.day!==undefined?'활동 '+(i+1)+' · '+(extra.day===0?'출발 전':extra.day+'일차'):['사전학습','현장 탐구','성찰·통찰·성장'][i]||'추가 활동 '+(i+1);field.append(h);
 for(const [key,desc,max,tag] of [['title','활동 제목',100,'input'],['body','학습 내용',4000,'textarea'],['question','탐구·성찰 질문',400,'textarea']]){
  const l=document.createElement('label');l.textContent=desc;const el=document.createElement(tag);el.id='lesson-'+i+'-'+key;el.required=true;el.maxLength=max;if(tag==='textarea')el.rows=3;el.value=data[key]||'';l.append(el);field.append(l)
 }
 for(const [j,q] of (extra.extra_questions||[]).entries()){
  const label=document.createElement('label');label.textContent='심화 질문 '+(j+1);const input=document.createElement('textarea');input.id='extra-'+i+'-'+j;input.value=q.prompt;input.maxLength=400;input.required=true;label.append(input);field.append(label)
 }
 if(extra.mission||extra.photo||extra.source){const note=document.createElement('p');note.className='small';note.textContent='연결된 현장 미션·출처·사진은 그대로 보존됩니다.';field.append(note)}
 $('lesson-fields').append(field)
}
function refreshControls(){$('add-lesson').disabled=!!dayOverview||lessonExtras.length>=60;$('remove-lesson').disabled=!!dayOverview||lessonExtras.length<=3}
for(let i=0;i<3;i++)addLesson();refreshControls();
$('add-lesson').onclick=()=>{if(!dayOverview&&lessonExtras.length<60)addLesson();refreshControls()};
$('remove-lesson').onclick=()=>{if(!dayOverview&&lessonExtras.length>3){lessonExtras.pop();$('lesson-fields').lastElementChild.remove()}refreshControls()};

let mode=false,canCreate=false;
await setupAuth(actor=>{mode=localMode;canCreate=!!actor&&['owner','creator'].includes(actor.role);$('create').disabled=!canCreate;$('list').disabled=!actor;$('mode').textContent=!localMode?'정적 시연 모드 · JSON만 내보낼 수 있음':canCreate?'로컬 서버 연결됨 · 사업 생성 가능':'로컬 서버 연결됨 · 제작자 권한 필요';});
const token=authHeaders;
function collect(){
 if(!$('projectForm').reportValidity())throw Error('필수 입력과 가상 자료 확인을 완료하세요');
 const id=$('project-id').value.trim();if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)||id.endsWith('-'))throw Error('사업코드를 확인하세요');
 const schedule=$('schedule').value.split(/\r?\n/).filter(l=>l.trim()).map(line=>{let day;if(dayOverview){const j=line.indexOf('|');day=Number(line.slice(0,j).trim());if(!Number.isInteger(day)||day<1||day>dayOverview.length)throw Error('일차 확인');line=line.slice(j+1)}const pos=line.indexOf('|');if(pos<1||!line.slice(pos+1).trim())throw Error('일정은 시각 | 일정 형식입니다');const row={time:line.slice(0,pos).trim(),activity:line.slice(pos+1).trim()};if(dayOverview)row.day=day;return row});
 if(schedule.length>50||schedule.some(x=>x.time.length>40||x.activity.length>250))throw Error('일정 행 수 또는 길이를 확인하세요');
 return {schema_version:18,demo:true,id,title:$('project-title').value.trim(),type:$('type').value,year:Number($('year').value),participants:Number($('participants').value),unit:$('unit').value,period:$('period').value.trim(),objective:$('objective').value.trim(),meeting:$('meeting').value.trim(),safety:$('safety').value.trim(),schedule,...(dayOverview?{days:dayOverview}:{}),...(assessmentOverview?{assessment:assessmentOverview}:{}),lessons:lessonExtras.map((extra,i)=>({...extra,...(extra.extra_questions?{extra_questions:extra.extra_questions.map((q,j)=>({...q,prompt:$('extra-'+i+'-'+j).value.trim()}))}:{}),...Object.fromEntries(['title','body','question'].map(k=>[k,$('lesson-'+i+'-'+k).value.trim()]))}))};
}
function showResult(id,path){
 if(path!=='/v18/projects/'+id+'/')throw Error('생성 주소 검증 실패');
 const url=new URL(path,location.origin);if(url.origin!==location.origin)throw Error('주소 검증 실패');
 const a=$('generated-link');a.href=url.href;a.textContent=url.href;
 const code=qrcode(0,'M');code.addData(url.href);code.make();
 const canvas=$('qr'),n=code.getModuleCount(),ctx=canvas.getContext('2d');canvas.width=canvas.height=(n+8)*8;ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='black';for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(code.isDark(r,c))ctx.fillRect((c+4)*8,(r+4)*8,8,8);
 $('qr-download').href=canvas.toDataURL('image/png');$('result').hidden=false;
}
$('projectForm').onsubmit=async e=>{
 e.preventDefault();if(!canCreate)return;let p;
 try{
  p=collect();$('create').disabled=true;status('생성 및 검증 중…');$('result').hidden=true;
  const r=await fetch('api/projects',{method:'POST',headers:{...token(),'Content-Type':'application/json'},body:JSON.stringify(p)}),data=await r.json();
  if(!r.ok)throw Error(r.status===401?'관리자 인증을 확인하세요':r.status===409?'이미 사용 중인 사업코드입니다. 기존 자료는 보존되었습니다.':data.error||'생성 실패');
  const check=await fetch(data.path+'project.json',{cache:'no-store'});if(!check.ok||(await check.json()).id!==p.id)throw Error('생성 파일 조회 확인 실패');
  const page=await fetch(data.path,{cache:'no-store'});if(!page.ok)throw Error('생성 페이지 조회 실패');
  showResult(p.id,data.path);status('생성 성공 · 독립 페이지와 주소 검증 완료');
 }catch(e){status('생성 실패 · '+e.message)}finally{$('create').disabled=!canCreate}
};
$('export').onclick=()=>{try{const p=collect();downloadJSON(p.id+'.json',p);status('가상 사업 JSON 내보내기 완료')}catch(e){status('내보내기 실패 · '+e.message)}};
$('import').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{if(f.size>500000)throw Error('파일 크기 제한');const p=JSON.parse(await f.text());if(!Array.isArray(p.lessons)||(p.lessons.length<3||p.lessons.length>60))throw Error('활동 3~60개가 필요합니다');
  for(const [k,id] of [['id','project-id'],['title','project-title'],['type','type'],['year','year'],['participants','participants'],['unit','unit'],['period','period'],['objective','objective'],['meeting','meeting'],['safety','safety']])if(p[k]!==undefined)$(id).value=String(p[k]);
  dayOverview=Array.isArray(p.days)?structuredClone(p.days):null;assessmentOverview=p.assessment?structuredClone(p.assessment):null;
  $('schedule').value=(Array.isArray(p.schedule)?p.schedule:[]).map(x=>(dayOverview?x.day+' | ':'')+x.time+' | '+x.activity).join('\n');
  $('lesson-fields').replaceChildren();lessonExtras=[];p.lessons.forEach(addLesson);refreshControls();$('demo-confirm').checked=false;status('초안 읽기 완료 · 확인 및 새 코드로 생성하세요');
 }catch(e){status('초안 읽기 실패 · '+e.message)}
};
$('list').onclick=async()=>{try{const r=await fetch('api/projects',{headers:token(),cache:'no-store'});if(!r.ok)throw Error('토큰 또는 서버 연결 확인');const data=await r.json(),ul=$('project-list');ul.replaceChildren();for(const p of data.projects){const li=document.createElement('li'),a=document.createElement('a');a.href=p.path;a.textContent=p.title+' · '+p.id;li.append(a);ul.append(li)}status('사업 목록 조회 완료')}catch(e){status('목록 조회 실패 · '+e.message)}};
