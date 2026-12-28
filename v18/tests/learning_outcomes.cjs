const playwright=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-assessment-')),port='18794',base='http://127.0.0.1:'+port,url=base+'/v18/projects/kansai-study-demo/',engine=process.env.BROWSER||'chromium';
const env={...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(tmp,'db.sqlite'),KORSSD_PROJECTS_DIR:path.join(tmp,'projects'),KORSSD_ENABLE_LEGACY_TEST_AUTH:'1',KORSSD_ADMIN_TOKEN:'test-only'};
const pause=ms=>new Promise(r=>setTimeout(r,ms)),start=()=>spawn(process.env.PYTHON||'python3',['v18/server.py'],{cwd:root,env,stdio:'ignore'});
let server;
async function ready(){for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)return}catch{}await pause(50)}throw Error('server not ready')}
async function stop(){if(server&&server.exitCode===null){const ended=new Promise(r=>server.once('exit',r));server.kill();await ended}}
(async()=>{let browser;try{
 server=start();await ready();browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 const context=await browser.newContext({viewport:{width:375,height:812},acceptDownloads:true}),p=await context.newPage();p.setDefaultTimeout(15000);
 const cfg=JSON.parse(fs.readFileSync(path.join(root,'v18/projects/kansai-study-demo/project.json'),'utf8')),qs=cfg.assessment.questions;
 // Simulate prior release with original quiz response and recorded lesson; test additive migration.
 await p.goto(base+'/v18/');await p.evaluate(async()=>{const s=await import('/v18/rev12/storage.mjs'),old=await(await fetch('/v18/projects/kansai-study-demo/project.json')).json();delete old.assessment;for(const d of old.days)delete d.narration;for(const l of old.lessons)if(l.day!==2)delete l.learning;
 const {book}=await s.getOrCreate(old.id,old);book.record.quiz_answers={'arashiyama-bridge:bridge-place':1};book.record.notes[17]='이전 버전 보존';await s.updateBook(book.id,book.revision,book.record)});
 await p.goto(url);await p.waitForSelector('#assessment-pre .assessment-form summary');await p.locator('#assessment-pre .assessment-form summary').click();await p.waitForSelector('#assessment-pre input[type=radio]');
 assert.equal(await p.inputValue('#activity-note-17'),'이전 버전 보존');assert.match(await p.innerText('#quiz-feedback-arashiyama-bridge-bridge-place'),/정답입니다/);
 assert.equal(await p.locator('.learning-panel').count(),16);assert.equal(await p.locator('.quiz-block fieldset').count(),32);
 assert.equal(await p.locator('.narration-card audio').count(),4);assert.equal(await p.locator('#assessment-pre fieldset').count(),8);assert.equal(await p.locator('#assessment-post fieldset').count(),0);
 assert(await p.isDisabled('#assessment-pre-submit'));assert.equal(await p.locator('#assessment-results').count(),0);
 for(const [i,q] of qs.entries())await p.locator('#assessment-pre-'+q.id+'-'+(i<4?q.correct:(q.correct+1)%q.options.length)).check();
 await p.click('#assessment-pre-submit');await p.waitForSelector('#assessment-post fieldset',{state:'attached'});assert.equal(await p.locator('#assessment-results').count(),0);assert(await p.isDisabled('#assessment-pre-submit'));
 await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:50000});await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 // Confirm 4 full MP3 files in cache, real offline byte-range and audio playback.
 assert.equal(await p.evaluate(async()=>{const c=await caches.open('korssd-v18-projects-v1');return (await c.keys()).filter(k=>k.url.includes('/media/audio/')&&k.url.endsWith('.mp3')).length}),4);
 await stop();await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#assessment-post fieldset',{state:'attached'});
 const range=await p.evaluate(async()=>{const r=await fetch('../../media/audio/kansai-day-1-ko-v1.mp3',{headers:{Range:'bytes=0-127'}});return {status:r.status,length:(await r.arrayBuffer()).byteLength,range:r.headers.get('content-range')}});
 assert.equal(range.status,206);assert.equal(range.length,128);assert.match(range.range,/^bytes 0-127\/[0-9]+$/);
 await p.locator('#day-1 .audio-toggle').click();await p.waitForFunction(()=>{const a=document.querySelector('#day-1 audio');return !a.paused&&a.currentTime>0.15},undefined,{timeout:15000});await p.locator('#day-1 .audio-toggle').click();assert(await p.evaluate(()=>document.querySelector('#day-1 audio').paused));
 await p.locator('#assessment-post .assessment-form summary').click();
 for(const q of qs)await p.locator('#assessment-post-'+q.id+'-'+q.correct).check();
 await p.click('#assessment-post-submit');await p.waitForSelector('#assessment-results');assert.match(await p.innerText('.assessment-overall'),/50점 → 100점/);assert.match(await p.innerText('.assessment-overall'),/\+50%p/);assert.equal(await p.locator('.assessment-table tbody tr').count(),4);
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#assessment-results');assert.match(await p.innerText('.assessment-overall'),/50점 → 100점/);assert.equal(await p.inputValue('#activity-note-17'),'이전 버전 보존');
 const dl=p.waitForEvent('download');await p.click('#backup');const b=JSON.parse(fs.readFileSync(await(await dl).path(),'utf8'));assert.equal(b.books[cfg.id].record.assessment.id,cfg.assessment.id);assert.equal(Object.keys(b.books[cfg.id].record.assessment.pre.answers).length,8);assert.equal(Object.keys(b.books[cfg.id].record.assessment.post.answers).length,8);assert.equal(b.books[cfg.id].record.quiz_answers['arashiyama-bridge:bridge-place'],1);
 server=start();await ready();await p.reload();await p.waitForSelector('#assessment-results');assert.match(await p.innerText('.assessment-overall'),/50점 → 100점/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS '+engine+': 4 full cached MP3, offline 206 range and actual playback/pause, pre/post with feedback blocked until both, 50 to 100 and +50pp, prior quiz/notes, offline/reconnect, backup, device-only');
 }catch(e){console.error(e);process.exitCode=1;if(browser){fs.mkdirSync(path.join(root,'test-results'),{recursive:true});for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results',engine+'-learning-failure.png')}).catch(()=>{})}}
 finally{if(browser)await browser.close();await stop();fs.rmSync(tmp,{recursive:true,force:true})}})()
