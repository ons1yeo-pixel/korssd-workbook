const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-upgrade-')),port='18791',base='http://127.0.0.1:'+port,old='939ee8689dd607c3d4df60484d13323b5de81c58',engine=process.env.BROWSER||'chromium';
const oldArchive=spawnSync('git',['archive',old,'v18','qrcode.js','style.css'],{cwd:root,maxBuffer:20*1024*1024});assert.equal(oldArchive.status,0,oldArchive.stderr?.toString());
const extract=spawnSync('tar',['-x','-C',tmp],{input:oldArchive.stdout});assert.equal(extract.status,0,extract.stderr?.toString());
let proc;const pause=ms=>new Promise(r=>setTimeout(r,ms)),start=()=>spawn(process.env.PYTHON||'python3',['-m','http.server',port,'--bind','127.0.0.1'],{cwd:tmp,stdio:'ignore'});
async function ready(){for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/projects/germany/')).ok)return}catch{}await pause(50)}throw Error('server not ready')}
async function stop(){if(proc&&proc.exitCode===null){const exited=new Promise(r=>proc.once('exit',r));proc.kill();await exited}}
(async()=>{let browser;try{
 proc=start();await ready();browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 const context=await browser.newContext({viewport:{width:375,height:812}}),p=await context.newPage();p.setDefaultTimeout(20000);
 await p.goto(base+'/v18/projects/germany/');await p.waitForSelector('#lessons textarea');
 await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'));await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.fill('#reflection','구버전에서 보존할 합성 성찰');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 const oldSw=fs.readFileSync(path.join(tmp,'v18/sw.js'));
 // Deliberately leave the old SW installed and serving cached scripts during initial updated page load.
 fs.cpSync(path.join(root,'v18'),path.join(tmp,'v18'),{recursive:true});fs.writeFileSync(path.join(tmp,'v18/sw.js'),oldSw);
 await p.goto(base+'/v18/projects/kansai-study-demo/');await p.waitForSelector('#lessons textarea');
 assert.equal(await p.locator('#lessons textarea').count(),18);assert.match(await p.innerText('#workbook-load'),/18개.*10장/);assert.equal(await p.locator('#lessons img').count(),10);
 assert.equal(await p.evaluate(async()=> (await caches.keys()).includes('korssd-v18-shell-v5')),true);
 await p.fill('#activity-note-17','이전 캐시에서도 새 기록');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 // Deploy new SW only after the new content is already visible; refresh and wait for versioned cache.
 fs.copyFileSync(path.join(root,'v18/sw.js'),path.join(tmp,'v18/sw.js'));
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#activity-note-17'),'이전 캐시에서도 새 기록');
 await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:50000});
 assert.equal(await p.evaluate(async()=> (await caches.keys()).includes('korssd-v18-shell-v8')),true);
 await stop();await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#lessons textarea');
 assert.equal(await p.inputValue('#activity-note-17'),'이전 캐시에서도 새 기록');assert.equal(await p.locator('#lessons textarea').count(),18);
 for(const img of await p.locator('#lessons img').all()){await img.evaluate(el=>{el.loading='eager'});await img.evaluate(el=>el.decode());assert(await img.evaluate(el=>el.naturalWidth>0))}
 proc=start();await ready();await p.goto(base+'/v18/projects/germany/');await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#reflection'),'구버전에서 보존할 합성 성찰');
 console.log('PASS '+engine+': existing v5 worker held deliberately; first navigation loaded complete new project from versioned modules, old record preserved, new v8 offline cache and all photos restored');
 }catch(e){console.error(e);process.exitCode=1;if(browser){fs.mkdirSync(path.join(root,'test-results'),{recursive:true});for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results',engine+'-upgrade-failure.png'),fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close();await stop();fs.rmSync(tmp,{recursive:true,force:true})}})();
