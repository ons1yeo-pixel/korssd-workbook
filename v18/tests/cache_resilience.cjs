const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'../..'),engine=process.env.BROWSER||'chromium',port=18793,base='http://127.0.0.1:'+port,url=base+'/v18/projects/kansai-study-demo/';
let degraded=false,failedRequests=0;
const types={'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg','.mp3':'audio/mpeg','.css':'text/css'};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,base).pathname;if(req.method!=='GET'||!pathname.startsWith('/v18/')||pathname.includes('..')){res.writeHead(404);return res.end()}
 if(pathname.startsWith('/v18/api/')){res.writeHead(404);return res.end()}
 if(degraded&&(pathname==='/v18/projects/kansai-study-demo/'||pathname==='/v18/projects/kansai-study-demo/project.json')){
  failedRequests++;res.writeHead(503,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('temporary unavailable')
 }
 const file=path.join(root,pathname,pathname.endsWith('/')?'index.html':'');
 if(!file.startsWith(root+'/v18/')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(file).pipe(res)
});
(async()=>{let browser;try{
 await new Promise(r=>server.listen(port,'127.0.0.1',r));browser=await playwright[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM:undefined});
 const ctx=await browser.newContext({viewport:{width:360,height:780}}),p=await ctx.newPage();await p.goto(url+'#day-2');await p.waitForSelector('#day-2 .route-map svg');
 await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:30000});assert(await p.evaluate(()=>!!navigator.serviceWorker.controller));
 assert.equal(await p.locator('#day-nav a[aria-current=location]').getAttribute('href'),'#day-2');
 await p.fill('#activity-note-7','503 시험 기록');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 degraded=true;await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#day-2 .route-map svg');assert.equal(await p.inputValue('#activity-note-7'),'503 시험 기록');
 assert(failedRequests>=2);await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('기존 저장본'),undefined,{timeout:30000});
 await p.fill('#activity-note-7','오류 중 보존');await p.click('#save');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 degraded=false;await p.reload();await p.waitForSelector('#day-2 .route-map svg');assert.equal(await p.inputValue('#activity-note-7'),'오류 중 보존');await p.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:30000});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 console.log('PASS '+engine+': actual HTTP 503 for HTML and JSON, stored workbook and map rendered, honest cache status, learning record retained during outage and restored after recovery, mobile deep link selected');
 }catch(e){console.error(e);process.exitCode=1}finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}})()
