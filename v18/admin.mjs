import {setupAuth,authHeaders,legacyMode} from './auth-ui.mjs';
import {METRICS,validateAggregate,reportHTML} from './report.mjs';
const $=id=>document.getElementById(id);let data=null,active=null,actor=null,seq=0;
await setupAuth(a=>{actor=a;active=null;data=null;seq++;$('codes').value='';$('result').textContent='';$('stats-grid').replaceChildren();$('updated').textContent='';$('load').disabled=!a;$('list').disabled=!a;$('issue').disabled=!a||!['owner','leader'].includes(a.role);$('csv').disabled=true;$('report').disabled=true;$('outcome-grid').replaceChildren();$('report-state').textContent=''});
const validId=x=>/^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
function render(d,id){$('result').textContent=id+' · '+d.n+'/'+d.total+' · '+(100*d.n/d.total).toFixed(1)+'%';const grid=$('stats-grid');grid.replaceChildren();
 for(const [k,v] of [['대상',d.total+(d.unit==='family'?'가족':'명')],['응답',d.n+'건'],['미응답',Math.max(0,d.total-d.n)+'건'],['응답률',(100*d.n/d.total).toFixed(1)+'%'],['평균',d.avg??'—'],['팀별 응답',d.teams.join(' / ')],['발급 코드',d.issued??'시연']]){
  const card=document.createElement('div'),h=document.createElement('b'),p=document.createElement('p');card.className='lesson';h.textContent=k;p.textContent=v;card.append(h,p);grid.append(card)
 }
 $('outcome-grid').replaceChildren();$('report').disabled=true;
 if(d.outcomes){
  try{validateAggregate(d);
   const box=$('outcome-grid'),make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
   box.append(make('h3','만족도 분포'));
   for(const [i,n] of d.satisfaction_distribution.entries()){const label=make('p',(i+1)+'점 · '+n+'건'),bar=document.createElement('progress');bar.max=Math.max(1,d.n);bar.value=n;bar.style.width='100%';box.append(label,bar)}
   box.append(make('h3','교육성과 자기평가 · 유효 응답 '+d.outcomes.n+'건'));
   for(const [key,desc] of Object.entries(METRICS)){const v=d.outcomes.averages[key],label=make('p',desc+' · '+(v===null?'미응답':v.toFixed(2)+'/5')),bar=document.createElement('progress');bar.max=5;bar.value=v??0;bar.style.width='100%';box.append(label,bar)}
   box.append(make('p','자기평가 자료이며 객관적 교육성취의 직접 증거는 아닙니다.'));$('report').disabled=false;
  }catch{$('report-state').textContent='집계 불일치로 보고서 출력 차단'}
 }
 $('updated').textContent='마지막 갱신 '+new Date().toLocaleTimeString()+' · 30초마다 자동 갱신';$('csv').disabled=false;
}
async function load(id,manual=true){if(!actor||!validId(id))return;const ticket=++seq;if(manual){active=id;data=null;$('csv').disabled=true;$('report').disabled=true;$('stats-grid').replaceChildren();$('outcome-grid').replaceChildren();$('result').textContent='집계 조회 중…';$('report-state').textContent=''}
 try{const r=await fetch('api/stats/'+encodeURIComponent(id),{headers:authHeaders(),cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(ticket!==seq||active!==id)return;data=d;render(d,id)}
 catch{if(ticket!==seq)return;data=null;$('csv').disabled=true;$('report').disabled=true;$('outcome-grid').replaceChildren();$('result').textContent='접근 거부 또는 서버 미연동';$('stats-grid').replaceChildren();$('updated').textContent='갱신 실패 · 이전 통계 숨김'}
}
$('load').onclick=()=>load($('project').value.trim());
$('list').onclick=async()=>{try{const r=await fetch('api/projects',{headers:authHeaders(),cache:'no-store'});if(!r.ok)throw Error();const {projects}=await r.json();$('project-options').replaceChildren(...projects.map(p=>{const o=document.createElement('option');o.value=p.id;o.label=p.title;return o}));$('updated').textContent='허용된 사업 '+projects.length+'개 조회'}catch{$('updated').textContent='목록 조회 실패'}};
$('csv').onclick=()=>{if(!data)return;const a=document.createElement('a'),rows=['응답수,대상수,평균,1팀,2팀,3팀,응답률,미응답',[data.n,data.total,data.avg??'',...data.teams,(100*data.n/data.total).toFixed(1)+'%',Math.max(0,data.total-data.n)].join(',')],u=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\n')],{type:'text/csv'}));a.href=u;a.download='survey.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)};
$('report').onclick=()=>{try{if(!actor||!data||!active)throw Error('집계 조회 필요');const content=reportHTML(data,active),blob=new Blob([content],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='KORSSD-'+active+'-성과보고서.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);$('report-state').textContent='성과보고서 내려받기 완료 · 브라우저에서 인쇄/PDF 저장 가능'}catch(e){$('report-state').textContent='보고서 출력 실패 · '+e.message}};
$('issue').onclick=async()=>{const id=$('project').value.trim(),n=Number($('invite-count').value),team=Number($('invite-team').value);$('codes').value='';try{
 if(!validId(id)||!Number.isInteger(n)||n<1)throw Error('사업코드와 발급 수 확인');
 const r=await fetch('api/invites',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({project:id,team,count:n})});
 if(!r.ok)throw Error('권한 또는 대상 인원 한도 확인');const d=await r.json();$('codes').value=d.codes.join('\n');$('issue-status').textContent='발급 '+d.codes.length+'건 · 이 화면에서만 확인';
 }catch(e){$('issue-status').textContent='발급 실패 · '+e.message}};
setInterval(()=>{if(active&&actor&&!document.hidden)load(active,false)},30000);
