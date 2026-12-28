const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-test-')),port=process.env.TEST_PORT||'18781',base='http://127.0.0.1:'+port;
fs.mkdirSync(path.join(root,"test-results"),{recursive:true});
const proc=spawn(process.env.PYTHON||'python3',['v18/server.py'],{cwd:root,env:{...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(temp,'test.sqlite'),KORSSD_ADMIN_TOKEN:'test-only',KORSSD_ENABLE_LEGACY_TEST_AUTH:'1'},stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let browser;
 try{
  for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)break}catch{};await pause(50)}
  const engine=process.env.BROWSER||'chromium';browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
  const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const p=await context.newPage();p.setDefaultTimeout(10000);
  await p.goto(base+'/v1.6.html');await p.fill('#reflection','가상 V1.6 성찰');
  await p.selectOption('#score','4');await p.click('button[onclick="submitSurvey()"]');
  const raw16=await p.evaluate(()=>localStorage.getItem('korssd16demo'));
  await p.goto(base+'/');await p.fill('#reflection','가상 V1.7 성찰');
  const raw17=await p.evaluate(()=>localStorage.getItem('korssd17demo'));
  await p.goto(base+'/v18/');await p.click('#migrate');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('복사 2건'));
  assert.equal(await p.evaluate(()=>localStorage.getItem('korssd16demo')),raw16);assert.equal(await p.evaluate(()=>localStorage.getItem('korssd17demo')),raw17);
  await p.click('#migrate');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('복사 0건'));
  await p.goto(base+'/v18/projects/germany/');await p.waitForSelector('#lessons textarea');
  await p.fill('#reflection','초기 가상 기록');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
  const q=await context.newPage();await q.goto(base+'/v18/projects/germany/');await q.waitForSelector('#lessons textarea');
  assert.equal(await q.inputValue('#reflection'),'초기 가상 기록');
  await p.fill('#reflection','탭 A');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('자동 저장 성공'));
  await q.fill('#reflection','탭 B');await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('다른 탭에서 기록 변경'));
  const event=q.waitForEvent('download');await q.click('#backup');const backup=fs.readFileSync(await(await event).path());
  await q.goto(base+'/v18/');await q.setInputFiles('#restore',{name:'backup.json',mimeType:'application/json',buffer:backup});await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('충돌 보존 1건'));
  const restoreStatus=await q.innerText('#status');assert.match(restoreStatus,/복원 1건/);
  await p.reload();await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#reflection'),'탭 A');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await p.selectOption('#score','4');await p.click('#submit');await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('서버 저장 성공'));
  await p.selectOption('#score','5');await p.click('#submit');await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('서버 저장 성공'));
  const c=await browser.newContext();const b=await c.newPage();await b.goto(base+'/v18/projects/germany/');await b.waitForSelector('#lessons textarea');await b.selectOption('#score','3');await b.click('#submit');await b.waitForFunction(()=>document.querySelector('#response').textContent.includes('서버 저장 성공'));
  await b.goto(base+'/v18/admin.html');await b.fill('#token','test-only');await b.click('#load');await b.waitForFunction(()=>document.querySelector('#result').textContent.includes('2/30'));
  const download=b.waitForEvent('download');await b.click('#csv');assert.match(fs.readFileSync(await(await download).path(),'utf8'),/2,30,4,2,0,0/);
  console.log('PASS actual '+engine+': V1.6/V1.7 migration, original preservation, repeat import, two-tab conflict, backup restore, reload, two-browser server summary, CSV, mobile width');
 }catch(e){console.error(e);process.exitCode=1;if(browser){for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results',('failure-'+Math.random().toString(36).slice(2))+'.png'),fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close();proc.kill();fs.rmSync(temp,{recursive:true,force:true})}
})();
