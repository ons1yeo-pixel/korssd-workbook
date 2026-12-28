const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-offline-')),port='18786',base='http://127.0.0.1:'+port,project=base+'/v18/projects/germany/';
const env={...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(tmp,'survey.sqlite'),KORSSD_AUTH_DB:path.join(tmp,'auth.sqlite'),KORSSD_PROJECTS_DIR:path.join(tmp,'projects'),KORSSD_ENABLE_LEGACY_TEST_AUTH:'0'};
const pw='synthetic-password-only',python=process.env.PYTHON||'python3',engine=process.env.BROWSER||'chromium';
const init=spawnSync(python,['-c',"from auth import create_user;create_user('owner-test','synthetic-password-only','owner')"],{cwd:path.join(root,'v18'),env,stdio:'inherit'});assert.equal(init.status,0);
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});const spawnServer=()=>spawn(python,['v18/server.py'],{cwd:root,env,stdio:'ignore'});let proc=spawnServer();const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function stopServer(){if(proc&&proc.exitCode===null){const done=new Promise(r=>proc.once('exit',r));proc.kill();await done}}
async function readyServer(){for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)return}catch{};await pause(50)}throw Error('server not ready')}
(async()=>{let browser,context;try{
 await readyServer()
 browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 const admin=await browser.newPage();await admin.goto(base+'/v18/admin.html');await admin.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('로그인 필요'));await admin.fill('#username','owner-test');await admin.fill('#password',pw);await admin.click('#login');await admin.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('owner-test'));await admin.click('#issue');await admin.waitForFunction(()=>document.querySelector('#issue-status').textContent.includes('발급 1건'));const code=await admin.inputValue('#codes');
 context=await browser.newContext({viewport:{width:375,height:812},acceptDownloads:true});let p=await context.newPage();p.setDefaultTimeout(15000);
 await p.goto(project);await p.waitForSelector('#lessons textarea');await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:25000});
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.fill('#invite',code);await p.click('#prepare-invite');await p.waitForFunction(()=>document.querySelector('#invite-info').textContent.includes('코드 확인 완료'));
 await p.fill('#reflection','온라인 합성 성찰');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await stopServer();await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#lessons textarea');assert.match(await p.innerText('#title'),/독일 문학기행/);assert.equal(await p.inputValue('#reflection'),'온라인 합성 성찰');assert.match(await p.innerText('#mode'),/오프라인/);
 // Offline after a full reload — use previously verified code, do not claim server acceptance.
 await p.fill('#invite',code);await p.click('#prepare-invite');await p.waitForFunction(()=>document.querySelector('#invite-info').textContent.includes('오프라인 확인'));
 await p.fill('#reflection','오프라인 합성 성찰');await p.selectOption('#score','4');await p.click('#submit');await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('동기화 대기'));
 await p.close();p=await context.newPage();await p.goto(project,{waitUntil:'domcontentloaded'});await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#reflection'),'오프라인 합성 성찰');assert.match(await p.innerText('#response'),/동기화 대기/);
 const cachePaths=await p.evaluate(async()=>{const keys=await caches.keys(),out=[];for(const k of keys.filter(k=>k.startsWith('korssd-v18-'))){for(const rq of await(await caches.open(k)).keys())out.push(new URL(rq.url).pathname)}return out});
 assert(cachePaths.includes('/v18/projects/germany/'));assert(cachePaths.includes('/v18/projects/germany/project.json'));assert(!cachePaths.some(x=>/\/api\/|admin\.html|creator\.html/.test(x)));
 const unvisited=await context.newPage();await unvisited.goto(base+'/v18/projects/unvisited-demo/',{waitUntil:'domcontentloaded'});assert.match(await unvisited.innerText('body'),/아직 기기에 저장되지 않았습니다/);await unvisited.close();
 proc=spawnServer();await readyServer();await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('서버 저장 성공'),undefined,{timeout:25000});
 await admin.click('#load');await admin.waitForFunction(()=>document.querySelector('#result').textContent.includes('1/30'));
 await p.reload();await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#reflection'),'오프라인 합성 성찰');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS actual '+engine+': initial offline cache, real server stop/restart and full offline reload, offline re-entry of verified code, offline save and page close/reopen, queue retention and online sync, no API/admin cache, unvisited-page fallback, single server response');
 }catch(e){console.error(e);process.exitCode=1;if(browser){for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results',engine+'-offline-failure-'+Math.random().toString(36).slice(2)+'.png'),fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close();await stopServer();fs.rmSync(tmp,{recursive:true,force:true})}})();
