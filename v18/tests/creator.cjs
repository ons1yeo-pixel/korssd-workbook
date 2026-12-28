const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),{PNG}=require('pngjs'),decode=require('jsqr');
const root=path.resolve(__dirname,'../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-creator-')),port='18783',base='http://127.0.0.1:'+port;
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
const proc=spawn(process.env.PYTHON||'python3',['v18/server.py'],{cwd:root,env:{...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(temp,'test.sqlite'),KORSSD_PROJECTS_DIR:path.join(temp,'projects'),KORSSD_ADMIN_TOKEN:'test-only',KORSSD_ENABLE_LEGACY_TEST_AUTH:'1'},stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let browser;try{
 for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)break}catch{};await pause(50)}
 const engine=process.env.BROWSER||'chromium';browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});const p=await ctx.newPage();p.setDefaultTimeout(10000);
 await p.goto(base+'/v18/creator.html');await p.waitForFunction(()=>document.querySelector('#mode').textContent.includes('생성 가능'));
 await p.fill('#token','test-only');await p.fill('#project-id','forest-test');await p.fill('#project-title','가상 숲 체험학습');await p.selectOption('#type','domestic');await p.fill('#participants','17');await p.fill('#period','가상 1일차');await p.fill('#objective','생태 관찰');await p.fill('#meeting','09:00 가상 집결');await p.fill('#safety','가상 안전 수칙');await p.fill('#schedule','09:00 | 집결\n10:00 | 관찰 미션');
 for(let i=0;i<3;i++){await p.fill('#lesson-'+i+'-title','활동 '+(i+1));await p.fill('#lesson-'+i+'-body','합성 콘텐츠 '+(i+1));await p.fill('#lesson-'+i+'-question','합성 질문 '+(i+1))}
 await p.check('#demo-confirm');
 const ex=p.waitForEvent('download');await p.click('#export');const def=fs.readFileSync(await(await ex).path());assert.equal(JSON.parse(def).id,'forest-test');
 await p.click('#create');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('생성 성공'));assert.equal(await p.getAttribute('#generated-link','href'),base+'/v18/projects/forest-test/');
 const qr=p.waitForEvent('download');await p.click('#qr-download');const png=PNG.sync.read(fs.readFileSync(await(await qr).path()));assert.equal(decode(png.data,png.width,png.height).data,base+'/v18/projects/forest-test/');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.click('#create');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('이미 사용 중인 사업코드'));
 await p.setInputFiles('#import',{name:'forest.json',mimeType:'application/json',buffer:def});await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('초안 읽기 완료'));assert.equal(await p.isChecked('#demo-confirm'),false);
 await p.fill('#project-id','museum-test');await p.fill('#project-title','가상 박물관 체험학습');await p.fill('#participants','22');await p.check('#demo-confirm');await p.click('#create');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('생성 성공'));assert.equal(await p.getAttribute('#generated-link','href'),base+'/v18/projects/museum-test/');
 await p.click('#list');await p.waitForFunction(()=>document.querySelector('#project-list').textContent.includes('museum-test'));assert.match(await p.innerText('#project-list'),/forest-test/);
 const a=await ctx.newPage();await a.goto(base+'/v18/projects/forest-test/');await a.waitForSelector('#lessons textarea');assert.match(await a.innerText('#title'),/숲 체험학습/);assert.match(await a.innerText('#project-schedule'),/관찰 미션/);assert.match(await a.innerText('#project-meta'),/17명/);assert.match(await a.innerText('#lessons'),/합성 콘텐츠 1/);
 await a.fill('#reflection','숲 연구 기록');await a.click('#save');await a.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await a.goto(base+'/v18/projects/museum-test/');await a.waitForSelector('#lessons textarea');assert.equal(await a.inputValue('#reflection'),'');assert.match(await a.innerText('#project-meta'),/22명/);await a.fill('#reflection','박물관 기록');await a.click('#save');await a.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await a.goto(base+'/v18/projects/forest-test/');await a.waitForSelector('#lessons textarea');assert.equal(await a.inputValue('#reflection'),'숲 연구 기록');
 console.log('PASS actual '+engine+': creator form, JSON export/import, two independent project pages, decoded PNG QR exact URL, duplicate rejection, project list, mobile width, separate saved records');
 }catch(e){console.error(e);process.exitCode=1;if(browser){for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results','creator-failure-'+Math.random().toString(36).slice(2)+'.png'),fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close();proc.kill();fs.rmSync(temp,{recursive:true,force:true})}})();
