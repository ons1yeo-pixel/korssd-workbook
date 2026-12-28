// KORSSD Phase 1–2: isolated browser vault, migration and non-destructive merge.
export const DB_NAME='korssd-v18-vault',STORE='vault',KEY='state',EMPTY=()=>({version:18,revision:0,books:{},imported:[]});
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const str=x=>typeof x==='string';
const sequence=(a,test,n)=>Array.isArray(a)&&a.length===n&&a.every(test);
const metricKeys=['learning','safety','cooperation','citizenship'];
const metrics=x=>plain(x)&&Object.keys(x).length===4&&metricKeys.every(k=>Number.isInteger(x[k])&&x[k]>=1&&x[k]<=5);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const clone=x=>JSON.parse(JSON.stringify(x));
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':plain(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const idOK=x=>str(x)&&/^[a-z0-9][a-z0-9-]{0,99}$/.test(x);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
export function validateRecord(r){
 if(!plain(r)||!plain(r.project)||!str(r.project.title)||!r.project.title.trim()||!Array.isArray(r.project.lessons)||r.project.lessons.length<3||r.project.lessons.length>60||!r.project.lessons.every(l=>plain(l)&&str(l.title)&&l.title.trim()&&str(l.question)&&l.question.trim()&&(l.body===undefined||str(l.body)))||!sequence(r.notes,str,r.project.lessons.length)||!sequence(r.done,x=>typeof x==='boolean',r.project.lessons.length)||!str(r.reflection)||!plain(r.rows))throw Error('잘못된 학습 기록');
 if(r.answers!==undefined){
  const available=new Set(r.project.lessons.flatMap(l=>(Array.isArray(l.extra_questions)?l.extra_questions:[]).map(q=>l.id+':'+q.id)));
  if(!plain(r.answers)||Object.keys(r.answers).length>300||Object.entries(r.answers).some(([k,v])=>!available.has(k)||!str(v)||v.length>5000))throw Error('잘못된 심화 학습 기록');
 }
 if(r.quiz_answers!==undefined){
  const available=new Map(r.project.lessons.flatMap(l=>(Array.isArray(l.learning?.quiz)?l.learning.quiz:[]).map(q=>[l.id+':'+q.id,q.options?.length])));
  if(!plain(r.quiz_answers)||Object.keys(r.quiz_answers).length>300||Object.entries(r.quiz_answers).some(([k,v])=>!available.has(k)||!Number.isInteger(v)||v<0||v>=available.get(k)))throw Error('잘못된 퀴즈 기록');
 }
 if(r.assessment!==undefined){
  const cfg=r.project.assessment,a=r.assessment;
  if(!plain(cfg)||!idOK(cfg.id)||!Array.isArray(cfg.questions)||cfg.questions.length<4||cfg.questions.length>12||!plain(a)||a.id!==cfg.id||Object.keys(a).length!==3||!own(a,'pre')||!own(a,'post'))throw Error('잘못된 진단 기록');
  const keys=new Map(cfg.questions.map(q=>[q.id,q.options?.length]));
  if(keys.size!==cfg.questions.length||cfg.questions.some(q=>!idOK(q.id)||!Number.isInteger(q.correct)||q.correct<0||q.correct>=q.options?.length))throw Error('잘못된 진단 문항');
  for(const phase of ['pre','post']){
   const x=a[phase];
   if(!plain(x)||Object.keys(x).length!==2||!plain(x.answers)||!(x.submitted===null||int(x.submitted))||Object.entries(x.answers).some(([k,v])=>!keys.has(k)||!Number.isInteger(v)||v<0||v>=keys.get(k))||(x.submitted!==null&&Object.keys(x.answers).length!==keys.size))throw Error('잘못된 진단 응답')
  }
  if(a.pre.submitted===null&&(a.post.submitted!==null||Object.keys(a.post.answers).length)||a.post.submitted!==null&&a.post.submitted<a.pre.submitted)throw Error('진단 순서 오류')
 }
 for(const [k,v] of Object.entries(r.rows))if(!/^(local|demo([0-9]|1[0-9]|2[0-8]))$/.test(k)||!plain(v)||![1,2,3].includes(v.team)||![1,2,3,4,5].includes(v.score)||(v.outcomes!==undefined&&!metrics(v.outcomes)))throw Error('잘못된 응답 기록');
 if(![r.saved,r.answered].every(x=>x===undefined||int(x)))throw Error('잘못된 저장 시각');
 if(r.sync!==undefined){
  const s=r.sync;
  if(!plain(s)||!str(s.device)||!int(s.revision)||!(s.pending===null||plain(s.pending)))throw Error('잘못된 동기화 기록');
  if(s.pending!==null&&(!idOK(s.pending.project)||s.pending.device!==s.device||s.pending.revision!==s.revision||![1,2,3,4,5].includes(s.pending.score)||![1,2,3].includes(s.pending.team)||(s.pending.outcomes!==undefined&&!metrics(s.pending.outcomes))))throw Error('잘못된 대기 응답');
 }
 return clone(r);
}
export function validateVault(v){
 if(!plain(v)||v.version!==18||!int(v.revision)||!plain(v.books)||!Array.isArray(v.imported)||!v.imported.every(str))throw Error('잘못된 V1.8 보관함');
 for(const [id,b] of Object.entries(v.books)){
  if(!idOK(id)||!plain(b)||b.id!==id||!str(b.source)||!int(b.revision))throw Error('잘못된 사업 식별자');
  validateRecord(b.record);
 }
 return clone(v);
}
export async function digest(x){const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canon(x)));return Array.from(new Uint8Array(a),b=>b.toString(16).padStart(2,'0')).join('');}
export async function legacyBooks(raw,version){
 const parsed=typeof raw==='string'?JSON.parse(raw):raw;
 let records;
 if(version===16)records=[parsed];
 else if(version===17&&plain(parsed)&&parsed.version===17&&Array.isArray(parsed.books)&&parsed.books.length&&int(parsed.active)&&parsed.active<parsed.books.length)records=parsed.books;
 else throw Error('지원하지 않는 구버전 백업');
 const result=[],occurrences={};
 for(let i=0;i<records.length;i++){
  const record=validateRecord(records[i]);if(record.project.lessons.length!==3)throw Error('잘못된 구버전 활동 수');const h=await digest(record);
  occurrences[h]=(occurrences[h]||0)+1;
  result.push({id:'legacy-'+h+'-'+occurrences[h],source:'V1.'+(version-10)+' / '+(i+1),revision:0,record});
 }
 return result;
}
export async function mergeBooks(current,incoming){
 const v=validateVault(current);const candidates=incoming.map(b=>{if(!plain(b)||!idOK(b.id)||!str(b.source)||!int(b.revision))throw Error('잘못된 가져오기 항목');return {...clone(b),record:validateRecord(b.record)};});
 let added=0,skipped=0,conflicts=0;
 for(const b of candidates){
  const h=await digest(b.record),currentMatch=Object.values(v.books).some(x=>canon(x.record)===canon(b.record)&&x.id===b.id);
  // Cross-version exact legacy duplicate: skip only legacy snapshots, not distinct new projects.
  const legacyMatch=b.id.startsWith('legacy-')&&own(v.books,b.id)&&canon(v.books[b.id].record)===canon(b.record);
  if(currentMatch||legacyMatch){skipped++;continue}
  let id=b.id;
  if(own(v.books,id)){id='recovered-'+await digest({id,record:b.record});if(own(v.books,id)&&canon(v.books[id].record)===canon(b.record)){skipped++;continue}if(own(v.books,id))throw Error('복원 식별자 충돌');conflicts++;}
  v.books[id]={...b,id,source:id===b.id?b.source:b.source+' / 충돌 복원본',revision:0};added++;
 }
 return {vault:v,added,skipped,conflicts};
}
export async function parseBackup(raw){
 if(str(raw)&&raw.length>10*1024*1024)throw Error('백업 크기 제한');
 const p=str(raw)?JSON.parse(raw):raw;
 if(p?.version===18)return Object.values(validateVault(p).books);
 if(p?.version===17)return legacyBooks(p,17);
 return legacyBooks(p,16);
}
export function freshRecord(project){return {project:clone(project),notes:project.lessons.map(()=>''),done:project.lessons.map(()=>false),reflection:'',rows:{}}}
export function openVault(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('다른 탭이 보관함을 사용 중'));
 });
}
export async function readVault(){
 const db=await openVault();
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).get(KEY);r.onsuccess=()=>{try{resolve(r.result?validateVault(r.result):EMPTY())}catch(e){reject(e)}};r.onerror=()=>reject(r.error);tx.onabort=()=>reject(tx.error)})}finally{db.close()}
}
// Compare revision inside one IndexedDB read-write transaction. Never overwrite on conflict.
export async function compareAndSwap(expected,next){
 const v=validateVault(next);if(v.revision!==expected)throw Error('잘못된 기준 리비전');const db=await openVault();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite'),os=tx.objectStore(STORE),r=os.get(KEY);let saved,err;
  r.onsuccess=()=>{try{const cur=r.result?validateVault(r.result):EMPTY();if(cur.revision!==expected){err=Error('CONFLICT');tx.abort();return}saved={...v,revision:expected+1};os.put(saved,KEY)}catch(e){err=e;tx.abort()}};
  tx.oncomplete=()=>resolve(saved);tx.onabort=()=>reject(err||tx.error||Error('저장 실패'));tx.onerror=()=>{};
 })}finally{db.close()}
}
export async function importLegacy(){
 // Never write or delete source keys; corrupt source is preserved and reported.
 const source=[['korssd16demo',16],['korssd17demo',17]],all=[],errors=[];
 for(const [key,ver] of source){try{const raw=localStorage.getItem(key);if(raw!==null)all.push(...await legacyBooks(raw,ver))}catch(e){errors.push(key+': '+e.message)}}
 const current=await readVault(),known=new Set(current.imported),fresh=all.filter(b=>!known.has(b.id)),result=await mergeBooks(current,fresh);
 result.skipped+=all.length-fresh.length;
 const old=known.size;for(const b of fresh)known.add(b.id);result.vault.imported=[...known];
 if(result.added||known.size!==old)result.vault=await compareAndSwap(current.revision,result.vault);
 return {...result,errors};
}
export async function restore(raw){
 const incoming=await parseBackup(raw);const current=await readVault(),result=await mergeBooks(current,incoming);
 if(result.added)result.vault=await compareAndSwap(current.revision,result.vault);return result;
}
export async function getOrCreate(id,project){
 if(!idOK(id))throw Error('잘못된 사업 ID');const v=await readVault();
 if(own(v.books,id))return {vault:v,book:v.books[id]};
 const b={id,source:'V1.8 / 신규',revision:0,record:freshRecord(project)};validateRecord(b.record);
 v.books[id]=b;const saved=await compareAndSwap(v.revision,v);return {vault:saved,book:saved.books[id]};
}
export async function updateBook(id,expected,record){
 validateRecord(record);const current=await readVault(),book=current.books[id];if(!book||book.revision!==expected)throw Error('CONFLICT');
 current.books[id]={...book,record:clone(record),revision:book.revision+1};
 const saved=await compareAndSwap(current.revision,current);return saved.books[id];
}
export function backupSafe(data){const copy=clone(data);for(const b of Object.values(copy.books||{})){const pending=b.record?.sync?.pending;if(pending&&own(pending,'invite')){delete pending.invite;pending.needsInvite=true}}return copy}
export function downloadJSON(name,data){data=backupSafe(data);const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
