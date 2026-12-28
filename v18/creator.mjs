import {downloadJSON} from './storage.mjs';
import {setupAuth,authHeaders,localMode} from './auth-ui.mjs';
const $=id=>document.getElementById(id),status=t=>$('status').textContent=t;
for(let i=0;i<3;i++){
 const field=document.createElement('div');field.className='lesson';
 const h=document.createElement('h3');h.textContent=['사전학습','현장 탐구','성찰·통찰·성장'][i];field.append(h);
 for(const [key,desc,max,tag] of [['title','활동 제목',100,'input'],['body','학습 내용',4000,'textarea'],['question','탐구·성찰 질문',400,'textarea']]){
  const l=document.createElement('label');l.textContent=desc;const el=document.createElement(tag);el.id='lesson-'+i+'-'+key;el.required=true;el.maxLength=max;if(tag==='textarea')el.rows=3;l.append(el);field.append(l)
 }
 $('lesson-fields').append(field)
}
let mode=false,canCreate=false;
await setupAuth(actor=>{mode=localMode;canCreate=!!actor&&['owner','creator'].includes(actor.role);$('create').disabled=!canCreate;$('list').disabled=!actor;$('mode').textContent=!localMode?'정적 시연 모드 · JSON만 내보낼 수 있음':canCreate?'로컬 서버 연결됨 · 사업 생성 가능':'로컬 서버 연결됨 · 제작자 권한 필요';});
const token=authHeaders;
function collect(){
 if(!$('projectForm').reportValidity())throw Error('필수 입력과 가상 자료 확인을 완료하세요');
 const id=$('project-id').value.trim();if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)||id.endsWith('-'))throw Error('사업코드를 확인하세요');
 const schedule=$('schedule').value.split(/\r?\n/).filter(l=>l.trim()).map(line=>{const pos=line.indexOf('|');if(pos<1||!line.slice(pos+1).trim())throw Error('일정은 시각 | 일정 형식입니다');return {time:line.slice(0,pos).trim(),activity:line.slice(pos+1).trim()}});
 if(schedule.length>50||schedule.some(x=>x.time.length>40||x.activity.length>250))throw Error('일정 행 수 또는 길이를 확인하세요');
 return {schema_version:18,demo:true,id,title:$('project-title').value.trim(),type:$('type').value,year:Number($('year').value),participants:Number($('participants').value),unit:$('unit').value,period:$('period').value.trim(),objective:$('objective').value.trim(),meeting:$('meeting').value.trim(),safety:$('safety').value.trim(),schedule,lessons:[0,1,2].map(i=>Object.fromEntries(['title','body','question'].map(k=>[k,$('lesson-'+i+'-'+k).value.trim()])))};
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
 try{if(f.size>100000)throw Error('파일 크기 제한');const p=JSON.parse(await f.text());if(!Array.isArray(p.lessons)||p.lessons.length!==3)throw Error('활동 3개가 필요합니다');
  for(const [k,id] of [['id','project-id'],['title','project-title'],['type','type'],['year','year'],['participants','participants'],['unit','unit'],['period','period'],['objective','objective'],['meeting','meeting'],['safety','safety']])if(p[k]!==undefined)$(id).value=String(p[k]);
  if(Array.isArray(p.schedule))$('schedule').value=p.schedule.map(x=>x.time+' | '+x.activity).join('\n');
  p.lessons.forEach((l,i)=>['title','body','question'].forEach(k=>$('lesson-'+i+'-'+k).value=String(l[k]??'')));$('demo-confirm').checked=false;status('초안 읽기 완료 · 확인 및 새 코드로 생성하세요');
 }catch(e){status('초안 읽기 실패 · '+e.message)}
};
$('list').onclick=async()=>{try{const r=await fetch('api/projects',{headers:token(),cache:'no-store'});if(!r.ok)throw Error('토큰 또는 서버 연결 확인');const data=await r.json(),ul=$('project-list');ul.replaceChildren();for(const p of data.projects){const li=document.createElement('li'),a=document.createElement('a');a.href=p.path;a.textContent=p.title+' · '+p.id;li.append(a);ul.append(li)}status('사업 목록 조회 완료')}catch(e){status('목록 조회 실패 · '+e.message)}};
