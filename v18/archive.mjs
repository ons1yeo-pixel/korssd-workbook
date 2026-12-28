import {readVault,importLegacy,restore,downloadJSON,updateBook} from './rev12/storage.mjs';
const $=id=>document.getElementById(id), status=msg=>$('status').textContent=msg;
async function show(){
 const v=await readVault(),ul=$('books');ul.replaceChildren();
 for(const b of Object.values(v.books)){
  const li=document.createElement('li'),details=document.createElement('details'),summary=document.createElement('summary'),area=document.createElement('pre'),button=document.createElement('button');
  summary.textContent=b.record.project.title+' · '+b.source;area.textContent=JSON.stringify({notes:b.record.notes,answers:b.record.answers,quiz_answers:b.record.quiz_answers,done:b.record.done,reflection:b.record.reflection,rows:b.record.rows},null,2);area.style.whiteSpace='pre-wrap';area.style.overflowWrap='anywhere';
  button.textContent='이 기록 백업';button.onclick=()=>downloadJSON('korssd-record-'+b.id+'.json',{version:18,revision:0,books:{[b.id]:b},imported:[]});details.append(summary,area,button);li.append(details);ul.append(li);
 }
 if(!Object.keys(v.books).length)ul.textContent='보관된 기록 없음';
}
$('migrate').onclick=async()=>{try{const r=await importLegacy();status('복사 '+r.added+'건 · 중복 '+r.skipped+'건 · 충돌 보존 '+r.conflicts+'건'+(r.errors.length?' · 읽기 오류(원본 유지): '+r.errors.join('; '):''));await show()}catch(e){status('승계 실패 · 원본 유지 · '+e.message)}};
$('backup').onclick=async()=>{try{downloadJSON('KORSSD-V18-backup.json',await readVault());status('백업 파일을 이 기기에 저장합니다')}catch(e){status('백업 실패 · '+e.message)}};
$('restore').onchange=async(e)=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>10*1024*1024)throw Error('백업 크기 제한');const r=await restore(await f.text());status('복원 '+r.added+'건 · 중복 '+r.skipped+'건 · 충돌 보존 '+r.conflicts+'건');await show()}catch(e){status('복원 실패 · 기존 기록 유지 · '+e.message)}};
show().catch(e=>status('보관함 읽기 실패 · '+e.message));
