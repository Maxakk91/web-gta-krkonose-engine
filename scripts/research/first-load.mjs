// Run against a production preview. Exercise the first service-worker install,
// refresh and new game in a single empty mobile browser profile.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
const url=new URL(process.argv[2]??'http://127.0.0.1:5394/web-gta/');
const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE
  ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE} : {channel:'chrome'});
try{
 const context=await browser.newContext({viewport:{width:667,height:375},hasTouch:true,isMobile:true});
 // The normal browser suite deliberately disables shell registration.
 await context.addInitScript(()=>{
  Object.defineProperty(navigator,'webdriver',{value:false});
  window.longTasks=[];
  new PerformanceObserver(list=>window.longTasks.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask'});
 });
 const page=await context.newPage();
 const scene=new URL('play/world-start.scene.bin',url).href;
 const requests=[],errors=[];
 context.on('response',res=>{
  if(res.url()===scene)requests.push({worker:!!res.request().serviceWorker(),intercepted:res.fromServiceWorker(),status:res.status(),bytes:Number(res.headers()['content-length']??0)});
 });
 page.on('pageerror',e=>errors.push(e.message));
 const dir='artifacts/gameplay-audit/first-load';
 mkdirSync(dir,{recursive:true});
 for(const visit of ['first','repeat']){
  await page.goto(url.href,{waitUntil:'commit'});
  await page.waitForSelector('#play:enabled',{timeout:90000});
  const ready=await page.evaluate(()=>Math.round(performance.now()));
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});
  const info=await page.evaluate(async scene=>{
   const kept=await caches.match(scene,{cacheName:'web-gta-play-v1'});
   return {stored:!!kept,tag:kept?.headers.get('etag'),tasks:window.longTasks};
  },scene);
  assert.ok(info.stored,'The first download must be reusable before the first refresh');
  if(visit==='repeat'&&info.tag)assert.ok(requests.some(r=>r.worker&&r.status===304),JSON.stringify(requests));
  console.log(visit,JSON.stringify({ready,...info,requests:requests.splice(0)}));
  if(visit==='first')await page.screenshot({path:dir+'/start.png'});
 }
 await page.locator('#play').tap();
 await page.locator('#campaign-new').tap();
 await page.getByRole('button',{name:'Start new game',exact:true}).tap();
 await page.waitForSelector('#game-menu',{state:'hidden',timeout:60000});
 const stats=await page.evaluate(async()=>{
  const start=performance.now(),frames=[];
  window.longTasks=[];
  let last=start;
  while(last-start<10000){
   const t=await new Promise(requestAnimationFrame);
   if(t>last)frames.push(t-last);
   last=t;
  }
  frames.sort((a,b)=>a-b);
  return {callbacks:frames.length,p95:Math.round(frames[Math.floor(frames.length*.95)]),max:Math.round(frames.at(-1)),tasks:window.longTasks};
 });
 console.log('opening',JSON.stringify({stats,errors}));
 await page.screenshot({path:dir+'/opening.png'});
 if(errors.length)process.exitCode=1;
}finally{await browser.close();}
