import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyBooks,mergeBooks,validateRecord,validateVault,parseBackup,EMPTY,freshRecord} from '../storage.mjs';
const project={title:'합성',lessons:Array.from({length:3},(_,i)=>({title:'T'+i,body:'B',question:'Q'}))};
const record={...freshRecord(project),notes:['가상 A','',''],done:[true,false,false],reflection:'가상 성찰',rows:{local:{team:2,score:4}},saved:1760000000000};
const v17={version:17,active:1,books:[record,{...structuredClone(record),notes:['가상 B','','']}]};
test('V1.6 and multi-book V1.7 preserve all fields; exact duplicate dedupe',async()=>{
 const x=await legacyBooks(record,16),y=await legacyBooks(v17,17);assert.equal(x[0].id,y[0].id);
 const r=await mergeBooks(EMPTY(),[...x,...y]);assert.equal(r.added,2);assert.equal(r.skipped,1);assert.deepEqual(r.vault.books[x[0].id].record,record);assert.deepEqual(r.vault.books[y[1].id].record,v17.books[1]);
});
test('identical distinct V1.7 books preserved',async()=>{
 const b=await legacyBooks({version:17,active:0,books:[record,record]},17);assert.notEqual(b[0].id,b[1].id);assert.equal((await mergeBooks(EMPTY(),b)).added,2);
});
test('legacy backup schema rejects malformed object, does not touch current',async()=>{
 await assert.rejects(()=>parseBackup('{bad'));await assert.rejects(()=>parseBackup(JSON.stringify({...v17,books:[record,{...record,done:[true]}]})));assert.throws(()=>validateRecord({...record,rows:{local:{team:2,score:6}}}));
});
test('non-destructive merge retains newer record and conflicting backup copy',async()=>{
 const b=(await legacyBooks(record,16))[0];const a=(await mergeBooks(EMPTY(),[b])).vault;
 a.books[b.id].record.reflection='새로 수정';const previous=structuredClone(a);const r=await mergeBooks(a,[b]);assert.deepEqual(a,previous);assert.equal(r.conflicts,1);
 assert.equal(r.vault.books[b.id].record.reflection,'새로 수정');assert.equal(Object.values(r.vault.books).find(x=>x.id.startsWith('recovered')).record.reflection,record.reflection);
 assert.equal((await mergeBooks(r.vault,[b])).added,0);
});
test('V1.8 export round-trip and invalid ID refusal',async()=>{
 const a=(await mergeBooks(EMPTY(),await legacyBooks(v17,17))).vault;const from=await parseBackup(JSON.stringify(a));assert.equal((await mergeBooks(EMPTY(),from)).added,2);assert.throws(()=>validateVault({...a,books:{'../bad':Object.values(a.books)[0]}}));
});
test('backup removes anonymous response credential while preserving queued record',async()=>{
 const {backupSafe}=await import('../storage.mjs');
 const v=EMPTY(),r={...freshRecord(project),sync:{device:'test',revision:1,pending:{project:'demo',device:'test',revision:1,score:4,team:1,invite:'synthetic-do-not-export',inviteHash:'fingerprint'}}};
 v.books.demo={id:'demo',source:'test',revision:0,record:r};const exported=backupSafe(v);
 assert.equal(exported.books.demo.record.sync.pending.invite,undefined);assert.equal(exported.books.demo.record.sync.pending.needsInvite,true);assert.equal(v.books.demo.record.sync.pending.invite,'synthetic-do-not-export');
});
test('multi-day 18-activity records preserve final note, completion and backup; reject mismatches',async()=>{
 const rich={title:'4일차 합성',lessons:Array.from({length:18},(_,i)=>({id:'l-'+i,title:'L'+i,body:'B',question:'Q'}))};
 const r=freshRecord(rich);assert.equal(r.notes.length,18);r.notes[17]='마지막 활동';r.done[17]=true;
 const b={id:'kansai-study-demo',record:r,source:'test',revision:0};
 const v=(await mergeBooks(EMPTY(),[b])).vault,restored=await parseBackup(JSON.stringify(v));
 assert.equal(restored[0].record.notes[17],'마지막 활동');assert.equal(restored[0].record.done[17],true);
 assert.throws(()=>validateRecord({...r,notes:['','','']}));await assert.rejects(()=>legacyBooks(r,16));
});
test('quiz answers use stable IDs and survive backup; reject invalid options and unknown questions',async()=>{
 const project={title:'합성',lessons:Array.from({length:3},(_,i)=>({id:'slot-'+i,title:'T'+i,question:'Q',...(i===0?{learning:{quiz:[{id:'quiz-a',options:['A','B'],correct:1}]}}:{})}))};
 const r={...freshRecord(project),quiz_answers:{'slot-0:quiz-a':1}};const b={id:'demo',source:'synthetic',revision:0,record:r};
 const v=(await mergeBooks(EMPTY(),[b])).vault;assert.equal((await parseBackup(JSON.stringify(v)))[0].record.quiz_answers['slot-0:quiz-a'],1);
 assert.throws(()=>validateRecord({...r,quiz_answers:{'slot-0:quiz-a':2}}));assert.throws(()=>validateRecord({...r,quiz_answers:{'slot-1:unknown':0}}));
});
