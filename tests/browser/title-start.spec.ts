import {expect,test} from '@playwright/test';

test.use({viewport:{width:667,height:375},hasTouch:true,isMobile:true});

test('a dropped renderer import offers a single manual retry and keeps the requested campaign',async({page})=>{
 const path='/?campaign&touch=1';
 await page.route(/\/src\/render\/Renderer\.ts(?:\?|$)/,route=>route.abort(),{times:1});
 await page.goto(path);
 const retry=page.getByRole('button',{name:'Retry startup'});
 await expect(retry).toBeEnabled();
 await expect(page.locator('.menu-message')).toContainText('Check your connection');
 await retry.tap();
 await expect(page.getByRole('button',{name:'Start Game',exact:true})).toBeEnabled({timeout:30000});
 expect(new URL(page.url()).search).toBe('?campaign&touch=1');
});

test('the installed street redraws without a tap and the first gesture plays one loading cue',async({page})=>{
 test.setTimeout(65000);
 const tunes:string[]=[];
 page.on('request',request=>{if(request.url().includes('/audio/title/'))tunes.push(request.url());});
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/world-start.scene.bin',async route=>{
  const response=await route.fetch();
  await gate;
  await route.fulfill({response});
 });
 try{
  await page.goto('/?campaign&touch=1',{waitUntil:'domcontentloaded'});
  // Exhaust the redraw budget while the street is unavailable.
  await page.waitForFunction(()=>(window as any).__game?.state().frameProfile.frames>=3);
 }finally{release();}
 const start=page.getByRole('button',{name:'Start Game',exact:true});
 await expect(start).toBeEnabled({timeout:30000});
 const frames=()=>page.evaluate(()=>(window as any).__game.state().frameProfile.frames as number);
 await expect.poll(frames,{timeout:1500}).toBeGreaterThanOrEqual(6);
 expect(tunes).toEqual([]);
 await start.tap();
 const audio=()=>page.evaluate(()=>(window as any).__game.state().audio);
 await expect.poll(async()=>(await audio()).rms,{timeout:5000}).toBeGreaterThan(.001);
 expect(tunes).toHaveLength(1);
 expect(tunes[0]).toMatch(/\/title\/[0-3]\.m4a$/);
 for(const [width,height] of [[667,375],[568,320],[844,390]]){
  await page.setViewportSize({width,height});
  const boxes=await page.locator('#campaign-actions button:visible').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().toJSON()));
  expect(boxes).toHaveLength(4);
  for(const box of boxes){
   expect(box.height).toBeGreaterThanOrEqual(44);
   expect(box.bottom).toBeLessThanOrEqual(height);
   expect(box.right).toBeLessThan(width/2);
  }
 }
 await page.locator('#campaign-back').tap();
 await expect.poll(async()=>(await audio()).context).toBe('suspended');
 await page.locator('#audio').tap();
 await page.locator('#audio-muted').check();
 await start.tap();
 await expect(page.locator('#campaign-new')).toBeEnabled();
 expect(tunes).toHaveLength(1);
});

test('skipping the optional logo advances to the titles and a broken movie releases the menu',async({page})=>{
 await page.goto('/models.html');
 let release!:()=>void;
 const hold=new Promise<void>(resolve=>{release=resolve;});
 const movies:string[]=[];
 await page.route('**/*.mp4',async route=>{
  const name=new URL(route.request().url()).pathname;
  movies.push(name);
  if(name==='/Logo.mp4')await hold;
  await route.abort();
 });
 await page.evaluate(async()=>{
  const path='/src/ui/titleIntro.ts';
  const {showTitleIntro}=await import(path);
  showTitleIntro(['Logo.mp4','GTAtitles.mp4'].map(name=>new URL(name,location.href)),{master:.5,muted:true},()=>{
   document.body.dataset.finished='yes';
  });
 });
 try{
  await expect.poll(()=>movies).toEqual(['/Logo.mp4']);
  await page.getByRole('button',{name:'Skip',exact:true}).tap();
 }finally{release();}
 await expect.poll(()=>movies).toContain('/GTAtitles.mp4');
 await expect(page.locator('body')).toHaveAttribute('data-finished','yes');
 await expect(page.locator('.title-intro')).toHaveCount(0);
});

test('a movie can play past the startup deadline but a later stall releases the menu',async({page})=>{
 await page.clock.install();
 await page.goto('/models.html');
 let release!:()=>void;
 const hold=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/GTAtitles.mp4',async route=>{await hold;await route.abort();});
 try{
  await page.evaluate(async()=>{
   const path='/src/ui/titleIntro.ts';
   const {showTitleIntro}=await import(path);
   // Simulate successful playback followed by a network stall, without a movie file.
   HTMLMediaElement.prototype.play=async function(){this.dispatchEvent(new Event('playing'));};
   showTitleIntro([new URL('GTAtitles.mp4',location.href)],{master:.5,muted:true},()=>{
    document.body.dataset.finished='yes';
   });
   const movie=document.querySelector('video')!;
   Object.defineProperty(movie,'currentTime',{value:9});
  });
  await page.clock.fastForward(10000);
  await expect(page.getByRole('dialog',{name:'Opening movie'})).toBeVisible();
  await page.clock.fastForward(10000);
  await expect(page.locator('body')).toHaveAttribute('data-finished','yes',{timeout:1500});
  await expect(page.locator('.title-intro')).toHaveCount(0);
 }finally{release();}
});
