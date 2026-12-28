const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{PNG}=require('pngjs'),decode=require('jsqr'),qrcode=require('../../qrcode.js');
const http=require('node:http'),net=require('node:net');
const base='https://ons1yeo-pixel.github.io/korssd-workbook/',url=base+'v18/projects/kansai-study-demo/',engine=process.env.BROWSER||'chromium';
// WebKit's Playwright offline flag can abort navigation inside the automation engine.
// For that engine, disconnect a real HTTPS TCP tunnel instead; TLS stays end-to-end.
async function startTransport(){
 let disconnected=false,allowed=0,rejected=0;const sockets=new Set();
 const proxy=http.createServer((req,res)=>{res.writeHead(403);res.end()});
 proxy.on('connect',(req,client,head)=>{
  const target=new URL(base).hostname+':443';
  client.on('error',()=>{});client.on('close',()=>sockets.delete(client));sockets.add(client);
  if(req.url!==target||disconnected){if(req.url===target&&disconnected)rejected++;client.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');return}
  const remote=net.connect(443,new URL(base).hostname);sockets.add(remote);
  remote.on('error',()=>client.destroy());remote.on('close',()=>{sockets.delete(remote);client.destroy()});client.on('close',()=>remote.destroy());
  remote.once('connect',()=>{if(disconnected){remote.destroy();client.destroy();return}allowed++;client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)remote.write(head);client.pipe(remote);remote.pipe(client)})
 });
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
 return {server:'http://127.0.0.1:'+proxy.address().port,cut(){disconnected=true;for(const s of sockets)s.destroy()},resume(){disconnected=false},stats:()=>({allowed,rejected}),close:()=>new Promise(r=>{for(const s of sockets)s.destroy();proxy.close(r)})}
}
(async()=>{let browser,transport;try{
 if(engine==='webkit')transport=await startTransport();
 browser=await playwright[engine].launch(transport?{proxy:{server:transport.server}}:{});const context=await browser.newContext({viewport:{width:375,height:812},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(15000);const writes=[],external=[];page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.url());if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url())});
 await page.goto(base);assert.match(await page.title(),/V1\.7/);
 await page.goto(base+'v18/');assert.match(await page.title(),/V1\.8/);
 let code=qrcode(0,'M');code.addData(url);code.make();const n=code.getModuleCount(),scale=9,png=new PNG({width:(n+8)*scale,height:(n+8)*scale});png.data.fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const i=((y+4)*scale+dy)*png.width*4+((x+4)*scale+dx)*4;png.data[i]=png.data[i+1]=png.data[i+2]=0}
 const decoded=decode(png.data,png.width,png.height);assert.equal(decoded.data,url);fs.mkdirSync('public-test-results',{recursive:true});fs.writeFileSync('public-test-results/KORSSD_Kansai_public_QR.png',PNG.sync.write(png));
 await page.goto(decoded.data);await page.waitForSelector('#lessons textarea');assert.match(await page.innerText('#title'),/간사이/);assert.equal(await page.locator('#lessons textarea[id^=activity-note-]').count(),18);assert.equal(await page.locator('#lessons textarea.extra-answer').count(),36);assert.equal(await page.evaluate(()=>new Set([...document.querySelectorAll('#day-nav a')].map(x=>x.getBoundingClientRect().top)).size),1);assert.equal(await page.locator('#day-nav a').count(),5);assert.equal(await page.locator('#lessons img').count(),10);assert.equal(await page.locator('.route-map').count(),4);assert.equal(await page.locator('#day-2 .route-stops li').count(),3);assert.equal(await page.locator('#day-2 .visual-card').count(),5);assert.equal(await page.locator('#unit-kiyomizu .visual-structure svg').count(),1);assert.match(await page.locator('#day-2 .route-map figcaption').innerText(),/실제 도로가 아님/);
 await page.locator('#day-2 .route-map svg').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-route.png'});
 assert.equal(await page.locator('#day-2 svg a.route-pin').count(),3);
 await page.locator('#day-2 svg a.route-pin[href="#unit-kiyomizu"] .route-dot').click();assert.equal(new URL(page.url()).hash,'#unit-kiyomizu');
 await page.waitForFunction(()=>document.querySelector('#day-nav a[aria-current="location"]').hash==='#day-2');
 assert.equal(await page.evaluate(()=>{const r=document.querySelector('#day-nav').getBoundingClientRect();return r.top>=-1&&r.top<10&&r.bottom<80}),true);
 await page.locator('#unit-kiyomizu .visual-structure svg').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-building.png'});
 assert.equal(await page.locator('.learning-panel').count(),16);assert.equal(await page.locator('.quiz-block fieldset').count(),32);assert.equal(await page.locator('.visual-card').count(),16);assert.equal(await page.locator('.narration-card audio').count(),4);
 assert.equal(await page.locator('#day-2 .learning-panel').count(),5);assert.equal(await page.locator('#day-2 .fact-card').count(),15);assert.equal(await page.locator('#day-2 .quiz-block fieldset').count(),10);
 await page.click('#quiz-arashiyama-bridge-bridge-place-0');assert.match(await page.locator('#quiz-feedback-arashiyama-bridge-bridge-place').innerText(),/다시 생각해 보세요/);await page.click('#quiz-arashiyama-bridge-bridge-place-1');assert.match(await page.locator('#quiz-feedback-arashiyama-bridge-bridge-place').innerText(),/정답입니다/);assert.match(await page.innerText('#mode'),/정적 시연/);
 await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:55000});
 const cfg=await page.evaluate(async()=>await(await fetch('project.json')).json()),qs=cfg.assessment.questions;assert.equal(qs.length,8);
 assert.equal(await page.locator('#assessment-post fieldset').count(),0);assert(await page.isDisabled('#assessment-pre-submit'));await page.locator('#assessment-pre .assessment-form summary').click();
 for(const [i,q] of qs.entries())await page.locator('#assessment-pre-'+q.id+'-'+(i<4?q.correct:(q.correct+1)%q.options.length)).check();
 await page.click('#assessment-pre-submit');await page.waitForSelector('#assessment-post fieldset',{state:'attached'});assert.equal(await page.locator('#assessment-results').count(),0);
 assert.equal(await page.evaluate(async()=>{const c=await caches.open('korssd-v18-projects-v1');return(await c.keys()).filter(k=>k.url.includes('/media/audio/')&&k.url.endsWith('.mp3')).length}),4);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.fill('#activity-note-17','마지막 활동 합성 기록');await page.locator('#unit-growth .optional-questions summary').click();await page.fill('#extra-note-17-1','심화 실천 합성 기록');await page.check('#activity-done-17');await page.fill('#reflection','가상 HTTPS 시연 기록');await page.click('#save');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await page.selectOption('#score','4');for(const k of ['learning','safety','cooperation','citizenship'])await page.selectOption('#outcome-'+k,'5');await page.click('#submit');await page.waitForFunction(()=>document.querySelector('#response').textContent.includes('기기 내 응답 저장 성공'));
 await page.reload();await page.waitForSelector('#lessons textarea');assert.equal(await page.inputValue('#reflection'),'가상 HTTPS 시연 기록');assert.equal(await page.inputValue('#activity-note-17'),'마지막 활동 합성 기록');assert.equal(await page.inputValue('#extra-note-17-1'),'심화 실천 합성 기록');assert.match(await page.locator('#quiz-feedback-arashiyama-bridge-bridge-place').innerText(),/정답입니다/);assert.equal(await page.inputValue('#outcome-learning'),'5');assert.equal(await page.isChecked('#activity-done-17'),true);
 for(const img of await page.locator('#lessons img').all()){await img.evaluate(el=>{el.loading='eager'});await img.evaluate(el=>el.decode());assert(await img.evaluate(el=>el.naturalWidth>0))}
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 assert.equal(await page.evaluate(async()=>{const cache=await caches.open('korssd-v18-projects-v1');return !!(await cache.match(location.href.split('#')[0]))}),true);
 if(transport){assert(transport.stats().allowed>0);transport.cut();}else{await context.setOffline(true);await page.waitForFunction(()=>!navigator.onLine)}
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('#lessons textarea');assert.equal(await page.locator('#day-2 .route-map svg').count(),1);assert.equal(await page.locator('#day-2 .visual-card').count(),5);assert.equal(await page.inputValue('#activity-note-17'),'마지막 활동 합성 기록');
 await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('기존 저장본'),undefined,{timeout:35000});
 const range=await page.evaluate(async()=>{const r=await fetch('../../media/audio/kansai-day-1-ko-v1.mp3',{headers:{Range:'bytes=0-127'}});return {status:r.status,length:(await r.arrayBuffer()).byteLength,range:r.headers.get('content-range')}});
 assert.equal(range.status,206);assert.equal(range.length,128);assert.match(range.range,/^bytes 0-127\/[0-9]+$/);
 await page.locator('#day-1 .audio-toggle').click();await page.waitForFunction(()=>{const a=document.querySelector('#day-1 audio');return !a.paused&&a.currentTime>0.15},undefined,{timeout:15000});await page.locator('#day-1 .audio-toggle').click();
 await page.locator('#assessment-post .assessment-form summary').click();for(const q of qs)await page.locator('#assessment-post-'+q.id+'-'+q.correct).check();
 await page.click('#assessment-post-submit');await page.waitForSelector('#assessment-results');assert.match(await page.innerText('.assessment-overall'),/50점 → 100점/);assert.match(await page.innerText('.assessment-overall'),/\+50%p/);
 await page.locator('#assessment-results').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-assessment.png'});

 await page.fill('#activity-note-17','오프라인 학습 보존');await page.click('#save');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 if(transport){assert(transport.stats().rejected>0,'transport outage must reject actual HTTPS connection attempts');console.log('PASS WebKit transport outage',transport.stats());transport.resume()}else await context.setOffline(false);
 await page.reload();await page.waitForSelector('#lessons textarea');assert.equal(await page.inputValue('#activity-note-17'),'오프라인 학습 보존');assert.match(await page.innerText('.assessment-overall'),/50점 → 100점/);await page.fill('#activity-note-17','마지막 활동 합성 기록');await page.click('#save');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await page.locator('#day-2').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-kyoto.png'});
 await page.goto(base+'v18/projects/germany/');await page.waitForSelector('#lessons textarea');assert.match(await page.innerText('#title'),/독일 문학기행/);assert.equal(await page.locator('#lessons textarea').count(),3);assert.equal(await page.inputValue('#reflection'),'');
 await page.goto(url);await page.waitForSelector('#lessons textarea');assert.equal(await page.inputValue('#activity-note-17'),'마지막 활동 합성 기록');assert.equal(await page.inputValue('#extra-note-17-1'),'심화 실천 합성 기록');assert.match(await page.locator('#quiz-feedback-arashiyama-bridge-bridge-place').innerText(),/정답입니다/);assert.equal(await page.inputValue('#outcome-learning'),'5');
 await page.locator('#unit-arashiyama-bridge').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-mobile.png'});await page.locator('#quiz-arashiyama-bridge-bridge-place-1').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-quiz.png'});
 await page.goto(base+'v18/admin.html');await page.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('정적 시연'));assert.equal(await page.isDisabled('#load'),true);assert.equal(await page.isDisabled('#report'),true);
 assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
 console.log('PASS actual '+engine+': public HTTPS V1.7 and V1.8, decoded QR target, 375px participant, local save/reload, offline cached audio playback, paired 50→100 comparison, admin disabled, no network writes/external requests');
 }catch(e){console.error(e);process.exitCode=1;if(browser){fs.mkdirSync('public-test-results',{recursive:true});for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:'public-test-results/'+engine+'-failure.png'}).catch(()=>{})}}
 finally{if(browser)await browser.close();if(transport)await transport.close()}})()
