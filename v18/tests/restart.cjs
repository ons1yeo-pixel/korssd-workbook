const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'korssd-restart-')),port='18787',base='http://127.0.0.1:'+port,engine=process.env.BROWSER||'chromium',profile=path.join(tmp,'profile');
const env={...process.env,KORSSD_PORT:port,KORSSD_DB:path.join(tmp,'survey.sqlite'),KORSSD_AUTH_DB:path.join(tmp,'auth.sqlite'),KORSSD_PROJECTS_DIR:path.join(tmp,'projects'),KORSSD_ENABLE_LEGACY_TEST_AUTH:'0'};
const proc=spawn(process.env.PYTHON||'python3',['v18/server.py'],{cwd:root,env,stdio:'ignore'});const pause=ms=>new Promise(r=>setTimeout(r,ms));const launch=()=>playwright[engine].launchPersistentContext(profile,{viewport:{width:375,height:812},executablePath:engine==='chromium'?process.env.CHROMIUM:undefined,acceptDownloads:true});
fs.mkdirSync(path.join(root,'test-results'),{recursive:true});
(async()=>{let ctx;try{
 for(let i=0;i<100;i++){try{if((await fetch(base+'/v18/api/mode')).ok)break}catch{};await pause(50)}
 ctx=await launch();let p=ctx.pages()[0]||await ctx.newPage();await p.goto(base+'/v18/projects/germany/');await p.waitForSelector('#lessons textarea');await p.fill('#reflection','브라우저 재실행 합성기록');await p.locator('#lessons input').first().check();await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));await ctx.close();ctx=null;
 // A fresh browser process using the same profile directory, not just a new tab.
 ctx=await launch();p=ctx.pages()[0]||await ctx.newPage();await p.goto(base+'/v18/projects/germany/');await p.waitForSelector('#lessons textarea');assert.equal(await p.inputValue('#reflection'),'브라우저 재실행 합성기록');assert.equal(await p.locator('#lessons input').first().isChecked(),true);
 console.log('PASS actual '+engine+': close browser process and reopen same profile, persisted learning record and completion');
 }catch(e){console.error(e);process.exitCode=1;if(ctx)for(const p of ctx.pages())await p.screenshot({path:path.join(root,'test-results',engine+'-restart-failure.png'),fullPage:true}).catch(()=>{})}
 finally{if(ctx)await ctx.close();proc.kill();fs.rmSync(tmp,{recursive:true,force:true})}})();
