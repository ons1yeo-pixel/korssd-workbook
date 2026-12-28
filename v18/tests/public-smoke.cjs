const playwright=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{PNG}=require('pngjs'),decode=require('jsqr'),qrcode=require('../../qrcode.js');
const base='https://ons1yeo-pixel.github.io/korssd-workbook/',url=base+'v18/projects/kansai-study-demo/',engine=process.env.BROWSER||'chromium';
(async()=>{let browser;try{
 browser=await playwright[engine].launch();const context=await browser.newContext({viewport:{width:375,height:812},acceptDownloads:true});const page=await context.newPage();page.setDefaultTimeout(15000);const writes=[],external=[];page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.url());if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url())});
 await page.goto(base);assert.match(await page.title(),/V1\.7/);
 await page.goto(base+'v18/');assert.match(await page.title(),/V1\.8/);
 let code=qrcode(0,'M');code.addData(url);code.make();const n=code.getModuleCount(),scale=9,png=new PNG({width:(n+8)*scale,height:(n+8)*scale});png.data.fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(code.isDark(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const i=((y+4)*scale+dy)*png.width*4+((x+4)*scale+dx)*4;png.data[i]=png.data[i+1]=png.data[i+2]=0}
 const decoded=decode(png.data,png.width,png.height);assert.equal(decoded.data,url);fs.mkdirSync('public-test-results',{recursive:true});fs.writeFileSync('public-test-results/KORSSD_Kansai_public_QR.png',PNG.sync.write(png));
 await page.goto(decoded.data);await page.waitForSelector('#lessons textarea');assert.match(await page.innerText('#title'),/간사이/);assert.equal(await page.locator('#lessons textarea').count(),18);assert.equal(await page.locator('#day-nav a').count(),5);assert.equal(await page.locator('#lessons img').count(),10);assert.match(await page.innerText('#mode'),/정적 시연/);
 await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('오프라인 준비 완료'),undefined,{timeout:25000});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.fill('#activity-note-17','마지막 활동 합성 기록');await page.check('#activity-done-17');await page.fill('#reflection','가상 HTTPS 시연 기록');await page.click('#save');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('수동 저장 성공'));
 await page.selectOption('#score','4');await page.click('#submit');await page.waitForFunction(()=>document.querySelector('#response').textContent.includes('기기 내 응답 저장 성공'));
 await page.reload();await page.waitForSelector('#lessons textarea');assert.equal(await page.inputValue('#reflection'),'가상 HTTPS 시연 기록');assert.equal(await page.inputValue('#activity-note-17'),'마지막 활동 합성 기록');assert.equal(await page.isChecked('#activity-done-17'),true);
 for(const img of await page.locator('#lessons img').all()){await img.evaluate(el=>{el.loading='eager'});await img.evaluate(el=>el.decode());assert(await img.evaluate(el=>el.naturalWidth>0))}
 await page.locator('#day-2').scrollIntoViewIfNeeded();await page.screenshot({path:'public-test-results/'+engine+'-kyoto.png'});
 await page.goto(base+'v18/projects/germany/');await page.waitForSelector('#lessons textarea');assert.match(await page.innerText('#title'),/독일 문학기행/);assert.equal(await page.locator('#lessons textarea').count(),3);assert.equal(await page.inputValue('#reflection'),'');
 await page.goto(url);await page.waitForSelector('#lessons textarea');assert.equal(await page.inputValue('#activity-note-17'),'마지막 활동 합성 기록');
 await page.screenshot({path:'public-test-results/'+engine+'-mobile.png',fullPage:true});
 await page.goto(base+'v18/admin.html');await page.waitForFunction(()=>document.querySelector('#auth-state').textContent.includes('정적 시연'));assert.equal(await page.isDisabled('#load'),true);
 assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
 console.log('PASS actual '+engine+': public HTTPS V1.7 and V1.8, decoded QR target, 375px participant, local save/reload, offline cache prepared, admin disabled, no network writes/external requests');
 }catch(e){console.error(e);process.exitCode=1;if(browser){fs.mkdirSync('public-test-results',{recursive:true});for(const c of browser.contexts())for(const p of c.pages())await p.screenshot({path:'public-test-results/'+engine+'-failure.png',fullPage:true}).catch(()=>{})}}
 finally{if(browser)await browser.close()}})()
