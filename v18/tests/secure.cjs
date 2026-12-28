const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-secure-')),port='18785',base='http://127.0.0.1:'+port;
const env={...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(tmp,'survey.sqlite'),KORSSD_AUTH_DB:path.join(tmp,'auth.sqlite'),KORSSD_PROJECTS_DIR:path.join(tmp,'projects'),KORSSD_ENABLE_LEGACY_TEST_AUTH:'0'};
const pw='synthetic-password-only';const python=process.env.PYTHON||'python3';
const init=spawnSync(python,['-c',"from auth import create_user;create_user('owner-test','synthetic-password-only','owner');create_user('leader-test','synthetic-password-only','leader',['germany']);create_user('creator-test','synthetic-password-only','creator')"],{cwd:path.join(root,'v18'),env,stdio:'inherit'});assert.equal(init.status,0);
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});const proc=spawn(python,['v18/server.py'],{cwd:root,env,stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let browser;try{
 for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)break}catch{};await pause(50)}
 const engine=process.env.BROWSER||'chromium';browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 async function newPage(path){const c=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true}),p=await c.newPage();p.setDefaultTimeout(10000);await p.goto(base+path);return {c,p}}
 async function login(p,u){await p.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('로그인 필요'));await p.fill('#username',u);await p.fill('#password',pw);await p.click('#login');await p.waitForFunction(name=>document.querySelector('#auth-state').textContent.includes(name),u)}
 const {p:owner}=await newPage('/v18/admin.html');await owner.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('로그인 필요'));assert.equal(await owner.isDisabled('#load'),true);
 await login(owner,'owner-test');await owner.click('#load');await owner.waitForFunction(()=>document.querySelector('#result').textContent.includes('0/30'));
 await owner.fill('#invite-count','2');await owner.click('#issue');await owner.waitForFunction(()=>document.querySelector('#issue-status').textContent.includes('발급 2건'));
 const [a,b]=(await owner.inputValue('#codes')).split('\n');assert.equal(a.length,24);assert.notEqual(a,b);
 await owner.selectOption('#invite-team','2');await owner.fill('#invite-count','1');await owner.click('#issue');await owner.waitForFunction(()=>document.querySelector('#issue-status').textContent.includes('발급 1건'));const c=await owner.inputValue('#codes');
 const {p:creator}=await newPage('/v18/creator.html');await login(creator,'creator-test');assert.equal(await creator.isDisabled('#create'),false);
 await creator.fill('#project-id','secure-second');await creator.fill('#project-title','가상 별도 사업');await creator.fill('#participants','3');
 for(let i=0;i<3;i++){await creator.fill('#lesson-'+i+'-title','활동 '+i);await creator.fill('#lesson-'+i+'-body','내용');await creator.fill('#lesson-'+i+'-question','질문')}
 await creator.check('#demo-confirm');await creator.click('#create');await creator.waitForFunction(()=>document.querySelector('#status').textContent.includes('생성 성공'));
 const {p:leader}=await newPage('/v18/admin.html');await leader.clock.install();await leader.reload();await login(leader,'leader-test');await leader.fill('#project','secure-second');await leader.click('#load');await leader.waitForFunction(()=>document.querySelector('#result').textContent.includes('접근 거부'));assert.equal(await leader.isDisabled('#csv'),true);
 await leader.fill('#project','germany');await leader.click('#load');await leader.waitForFunction(()=>document.querySelector('#result').textContent.includes('0/30'));
 const lctx=leader.context();const forbidden=await lctx.newPage();await forbidden.goto(base+'/v18/creator.html');await forbidden.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('leader-test'));assert.equal(await forbidden.isDisabled('#create'),true);
 async function submit(code,score,edit=false,offline=false){
  const {c:context,p}=await newPage('/v18/projects/germany/');await p.waitForSelector('#lessons textarea');
  await p.fill('#reflection','학습·설문 상태 분리 시험');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));const learning=await p.innerText('#status');
  assert.match(await p.innerText('label[for=team]'),/소속팀/);assert.match(await p.innerText('label[for=score]'),/만족도/);assert.equal(await p.isHidden('#retry-sync'),true);
  await p.fill('#invite',code);if(edit)p.once('dialog',d=>d.accept());
  await p.click('#prepare-invite');await p.waitForFunction(()=>document.querySelector('#invite-info').textContent.includes('코드 확인 완료'));await p.selectOption('#score',String(score));
  if(offline){await context.setOffline(true);await p.click('#submit');await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('동기화 대기'));
    assert.equal(await p.isVisible('#retry-sync'),true);assert.match(await p.innerText('#survey-local'),/기기 내 응답 저장 성공/);const dl=p.waitForEvent('download');await p.click('#backup');const backup=fs.readFileSync(await(await dl).path(),'utf8');assert.equal(backup.includes(code),false);assert.match(backup,/needsInvite/);
    await context.setOffline(false);
  }else await p.click('#submit');
  await p.waitForFunction(()=>document.querySelector('#response').textContent.includes('서버 저장 성공'));assert.equal(await p.innerText('#status'),learning);assert.match(await p.innerText('#survey-local'),/기기 내 응답 저장 성공/);assert.equal(await p.isHidden('#retry-sync'),true);return p
 }
 await submit(a,4);await submit(b,3);await submit(c,5,false,true);await submit(a,5,true);
 await owner.click('#load');await owner.waitForFunction(()=>document.querySelector('#result').textContent.includes('3/30'));
 assert.match(await owner.innerText('#stats-grid'),/4.33/);assert.match(await owner.innerText('#stats-grid'),/2 \/ 1 \/ 0/);
 const dl=owner.waitForEvent('download');await owner.click('#csv');assert.match(fs.readFileSync(await(await dl).path(),'utf8'),/3,30,4.33,2,1,0,10.0%,27/);
 // 30s refresh on actual browser: advance browser clock, then confirm the remote fetch updates the previously loaded 0-count leader page.
 await leader.click('#load');await leader.waitForFunction(()=>document.querySelector('#result').textContent.includes('3/30'));
 const u=await leader.innerText('#updated');await leader.clock.fastForward(31000);await leader.waitForFunction(old=>document.querySelector('#updated').textContent!==old,u);assert.match(await leader.innerText('#updated'),/30초마다 자동 갱신/);
 await leader.click('#logout');await leader.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('로그인 필요'));assert.equal(await leader.isDisabled('#csv'),true);
 assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS actual '+engine+': account login/logout, role restrictions, scoped statistic access, 3 separate participant contexts, invite duplicate update, offline retry, credential-free backup, aggregate/CSV and 30s refresh');
 }catch(e){console.error(e);process.exitCode=1;if(browser){for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:path.join(root,'test-results','secure-failure-'+Math.random().toString(36).slice(2)+'.png'),fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close();proc.kill();fs.rmSync(tmp,{recursive:true,force:true})}})();
