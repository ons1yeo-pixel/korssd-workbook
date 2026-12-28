const playwright=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{spawn}=require('node:child_process'),{PNG}=require('pngjs'),decode=require('jsqr');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-content-')),engine=process.env.BROWSER||'chromium',base='http://127.0.0.1:18790',url=base+'/v18/projects/kansai-study-demo/';
const env={...process.env,KORSSD_PORT:'18790',KORSSD_DB:path.join(tmp,'db.sqlite'),KORSSD_PROJECTS_DIR:path.join(tmp,'projects'),KORSSD_ENABLE_LEGACY_TEST_AUTH:'1',KORSSD_ADMIN_TOKEN:'test-only'};
let server;const pause=ms=>new Promise(r=>setTimeout(r,ms)),start=()=>spawn(process.env.PYTHON||'python3',['v18/server.py'],{cwd:root,env,stdio:'ignore'});
async function ready(){for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)return}catch{}await pause(50)}throw Error('server not ready')}
async function stop(){if(server&&server.exitCode===null){const exited=new Promise(r=>server.once('exit',r));server.kill();await exited}}
(async()=>{let browser;try{
 server=start();await ready();browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 const ctx=await browser.newContext({viewport:{width:375,height:812},acceptDownloads:true}),p=await ctx.newPage();
 await p.goto(base+'/v18/');await p.evaluate(async()=>{const storage=await import('/v18/rev9/storage.mjs');const cfg=await(await fetch('/v18/projects/kansai-study-demo/project.json')).json();for(const l of cfg.lessons){delete l.extra_questions;delete l.learning;}for(const d of cfg.days)delete d.route;const {book}=await storage.getOrCreate(cfg.id,cfg);book.record.notes[0]='8단계 보존 기록';await storage.updateBook(book.id,book.revision,book.record)});
 await p.goto(url);await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#activity-note-0'),'8단계 보존 기록');assert.equal(await p.locator('#lessons textarea[id^=activity-note-]').count(),18);assert.equal(await p.locator('#lessons textarea.extra-answer').count(),36);assert.equal(await p.locator('#day-nav a').count(),5);
 assert.match(await p.locator('#day-2').innerText(),/도게츠쿄/);assert.match(await p.locator('#day-2').innerText(),/기요미즈데라/);assert.match(await p.locator('#day-2').innerText(),/도시샤대학/);
 assert.equal(await p.locator('#lessons img').count(),10);
 assert.equal(await p.locator('.route-map').count(),4);
 assert.equal(await p.locator('#day-2 .route-stops li').count(),3);assert.equal(await p.locator('#day-2 .route-map svg').count(),1);
 assert.equal(await p.locator('#day-2 .visual-card').count(),5);assert.equal(await p.locator('#unit-kiyomizu .visual-structure svg').count(),1);
 assert.match(await p.locator('#day-2 .route-map figcaption').innerText(),/실제 도로가 아님/);
 assert.equal(await p.locator('#day-2 svg a.route-pin').count(),3);
 await p.locator('#day-2 svg a.route-pin[href="#unit-kiyomizu"] .route-dot').click();assert.equal(new URL(p.url()).hash,'#unit-kiyomizu');
 await p.waitForFunction(()=>document.querySelector('#day-nav a[aria-current="location"]').hash==='#day-2');
 assert.equal(await p.evaluate(()=>{const n=document.querySelector('#day-nav').getBoundingClientRect();return n.top>=-1&&n.top<10&&n.bottom<80}),true);
 await p.locator('#day-nav a[href="#day-4"]').click();assert.equal(new URL(p.url()).hash,'#day-4');await p.waitForFunction(()=>document.querySelector('#day-nav a[aria-current="location"]').hash==='#day-4');
 await p.locator('#day-nav a[href="#day-2"]').click();assert.equal(new URL(p.url()).hash,'#day-2');
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.route-map,.route-map svg,.visual-card,.visual-card svg')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.width>0})),true);
 assert.equal(await p.locator('#day-2 .learning-panel').count(),5);assert.equal(await p.locator('#day-2 .fact-card').count(),15);assert.equal(await p.locator('#day-2 .quiz-block fieldset').count(),10);
 assert.equal(await p.locator('#day-2 .optional-questions').count(),5);assert.equal(await p.locator('#day-2 .optional-questions').first().getAttribute('open'),null);
 const wrong=p.locator('#quiz-arashiyama-bridge-bridge-place-0'),correct=p.locator('#quiz-arashiyama-bridge-bridge-place-1'),feedback=p.locator('#quiz-feedback-arashiyama-bridge-bridge-place');
 await wrong.click();assert.match(await feedback.innerText(),/다시 생각해 보세요/);await correct.click();assert.match(await feedback.innerText(),/정답입니다/);assert.match(await p.locator('#day-2 .quiz-summary').innerText(),/1 \/ 10문항 확인 · 현재 정답 1개/);
 await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:35000});await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 for(const img of await p.locator('#lessons img').all()){await img.scrollIntoViewIfNeeded();await img.evaluate(el=>{el.loading='eager'});await img.evaluate(el=>el.decode());assert(await img.evaluate(el=>el.naturalWidth>0))}
 assert.equal(await p.evaluate(()=>new Set([...document.querySelectorAll('#day-nav a')].map(x=>x.getBoundingClientRect().top)).size),1);await p.fill('#activity-note-17','마지막 합성 통찰');await p.fill('#extra-note-17-1','심화 실천 기록');await p.check('#activity-done-17');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));assert.match(await p.innerText('#progress-label'),/1 \/ 18/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const dl=p.waitForEvent('download');await p.click('#backup');const b=JSON.parse(fs.readFileSync(await(await dl).path(),'utf8'));assert.equal(b.books['kansai-study-demo'].record.notes[17],'마지막 합성 통찰');assert.equal(b.books['kansai-study-demo'].record.answers['growth:application'],'심화 실천 기록');assert.equal(b.books['kansai-study-demo'].record.quiz_answers['arashiyama-bridge:bridge-place'],1);
 await stop();await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#lessons textarea');assert.equal(await p.locator('#day-2 .route-map svg').count(),1);assert.equal(await p.locator('#day-2 .visual-card').count(),5);
 assert.equal(await p.inputValue('#activity-note-17'),'마지막 합성 통찰');assert.equal(await p.inputValue('#extra-note-17-1'),'심화 실천 기록');assert.match(await p.locator('#quiz-feedback-arashiyama-bridge-bridge-place').innerText(),/정답입니다/);assert.equal(await p.locator('#quiz-arashiyama-bridge-bridge-place-1').getAttribute('aria-pressed'),'true');assert.equal(await p.isChecked('#activity-done-17'),true);
 for(const img of await p.locator('#lessons img').all()){await img.evaluate(el=>{el.loading='eager'});await img.evaluate(el=>el.decode());assert(await img.evaluate(el=>el.naturalWidth>0))}
 await p.fill('#activity-note-0','오프라인 사전학습');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 server=start();await ready();await p.reload();await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#activity-note-0'),'오프라인 사전학습');
 // Import the automatically compiled rich JSON into creator, recreate under different code, decode actual QR, verify no lost day/lesson metadata.
 const c=await ctx.newPage();await c.goto(base+'/v18/creator.html');await c.waitForFunction(()=>document.querySelector('#mode').textContent.includes('생성 가능'));await c.fill('#token','test-only');
 const file=path.join(root,'v18/projects/kansai-study-demo/project.json');await c.setInputFiles('#import',file);await c.waitForFunction(()=>document.querySelector('#status').textContent.includes('초안 읽기 완료'));
 assert.equal(await c.locator('#lesson-fields .lesson').count(),18);await c.fill('#project-id','kansai-clone-demo');await c.fill('#project-title','가상 독립 복제 시험');await c.check('#demo-confirm');
 await c.click('#create');await c.waitForFunction(()=>document.querySelector('#status').textContent.includes('생성 성공'));
 const out=await(await fetch(base+'/v18/projects/kansai-clone-demo/project.json')).json();assert.equal(out.days.length,4);assert.equal(out.days[1].route.points.length,3);assert.equal(out.lessons.filter(l=>l.learning?.visual).length,5);assert.equal(out.lessons.length,18);assert.equal(out.lessons[7].photo,'bamboo');assert.equal(out.schedule.length,19);assert.equal(out.lessons.flatMap(l=>l.extra_questions).length,36);assert.equal(out.lessons.filter(l=>l.learning).length,5);
 const qr=c.waitForEvent('download');await c.click('#qr-download');const png=PNG.sync.read(fs.readFileSync(await(await qr).path()));assert.equal(decode(png.data,png.width,png.height).data,base+'/v18/projects/kansai-clone-demo/');
 const twin=await ctx.newPage();await twin.goto(base+'/v18/projects/kansai-clone-demo/');await twin.waitForSelector('#lessons textarea');assert.equal(await twin.inputValue('#activity-note-17'),'');
 console.log('PASS '+engine+': four day groups, 18 activities, 10 attributed photos offline, progress and final record preserved, rich creator JSON metadata, decoded QR, project isolation, mobile viewport');
 }catch(e){console.error(e);process.exitCode=1;if(browser){fs.mkdirSync(path.join(root,'test-results'),{recursive:true});for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results',engine+'-content-failure-'+Math.random().toString(36).slice(2)+'.png'),fullPage:false}).catch(()=>{})}}
 finally{if(browser)await browser.close();await stop();fs.rmSync(tmp,{recursive:true,force:true})}})();
