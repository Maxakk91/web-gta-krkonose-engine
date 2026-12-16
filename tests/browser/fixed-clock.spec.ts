import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
test('touch sessions use the phone catch-up limit and count game time from physics ticks',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.sim.player.grounded&&!g.state().terrainHold;});
 const samples=await page.evaluate(async()=>{
  const g=(window as any).__game,rows=[];
  let last=g.state().tick;
  for(let i=0;i<40;i++){
   await new Promise(requestAnimationFrame);
   const tick=g.state().tick;
   if(tick===last)continue;
   rows.push({tick,steps:tick-last,ms:g.gameTimeMs(),frame:g.gameFrame()});
   last=tick;
   // Include a long foreground frame, like the first view of a busy street.
   if(rows.length===2){
    const end=performance.now()+125;
    while(performance.now()<end) { /* delay one frame */ }
   }
  }
  return rows;
 });
 expect(samples.length).toBeGreaterThan(4);
 expect.soft(Math.max(...samples.map(s=>s.steps))).toBeLessThanOrEqual(4);
 expect(samples.find(s=>s.ms!==Math.floor(s.tick*1000/60))).toBeUndefined();
 expect(samples.find(s=>s.frame!==Math.floor(s.tick/2))).toBeUndefined();
});

test('a WAIT 0 loop advances once per game frame across fast redraws and catch-up steps',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.sim.player.grounded&&!g.state().terrainHold;});
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const request=window.requestAnimationFrame,queue:FrameRequestCallback[]=[];
  window.requestAnimationFrame=callback=>-queue.push(callback);
  g.setFrameLimiter(false);
  try{
   await new Promise<void>(resolve=>request(()=>resolve()));
   let time=performance.now();
   const draw=(elapsed:number)=>{
    time+=elapsed;
    for(const callback of queue.splice(0))callback(time);
   };
   draw(40);
   // An external thread isolates a sequence of zero waits from the story's own globals.
   const wait=[1,0,4,0],thread=r.startStreamed(Uint8Array.from(Array(80).fill(wait).flat())).thread;
   const rows=[];
   const menus=r.game.menus,process=menus.process.bind(menus);
   let menuPasses=0;
   menus.process=(...args:unknown[])=>{menuPasses++;return process(...args);};
   for(const [hz,count] of [[120,24],[60,12],[30,6],[20,4]]){
    menuPasses=0;
    const start=g.gameFrame(),ip=thread.ip,timer=thread.locals.getInt32(128,true);
    for(let i=0;i<count;i++)draw(1000/hz);
    rows.push({hz,menuPasses,frames:g.gameFrame()-start,waits:(thread.ip-ip)/wait.length,timer:thread.locals.getInt32(128,true)-timer});
   }
   // A key down and up in one short redraw must reach the next pad read once.
   const canvas=document.querySelector('canvas.world')!;
   for(const type of ['keydown','keyup'])canvas.dispatchEvent(new KeyboardEvent(type,{bubbles:true,code:'KeyS'}));
   const pad=[];
   let frame=g.gameFrame();
   for(let i=0;i<12;i++){
    draw(1000/120);
    if(g.gameFrame()===frame)continue;
    frame=g.gameFrame();pad.push(r.game.pads.pads[0].leftStickY);
   }
   // Use the same virtual press/release pair as the Gas button. Sample it
   // at physics boundaries, including redraws that complete no ticks.
   const path='/src/input/Input.ts',{Input}=await import(/* @vite-ignore */ path);
   const sample=Input.prototype.sampleMissionMouse,begin=g.sim.beginPlayerBreathFrame;
   const pedal:number[]=[];
   let controls:InstanceType<typeof Input>;
   Input.prototype.sampleMissionMouse=function(){controls=this;sample.call(this);};
   try{
    const start=g.state().tick;
    for(let i=0;i<18&&g.state().tick===start;i++)draw(1);
    g.sim.beginPlayerBreathFrame=function(dt:number){
     pedal.push(controls.vehiclePedals().accelerate);
     return begin.call(this,dt);
    };
    for(const frames of [[1,1,48],[50]]){
     controls!.hold('KeyW');
     controls!.releaseAfterFrame('KeyW');
     for(const ms of frames)draw(ms);
    }
   }finally{
    Input.prototype.sampleMissionMouse=sample;
    g.sim.beginPlayerBreathFrame=begin;
   }
   return {rows,pad,pedal};
  }finally{
   window.requestAnimationFrame=request;
   for(const callback of queue)request(callback);
  }
 });
 console.log('Mission cadence',JSON.stringify(result));
 expect(result.pedal).toEqual([1,0,0,1,0,0]);
 expect(result.pad).toEqual([128,0,0]);
 for(const row of result.rows){
  expect(row.menuPasses).toBe(row.frames);
  expect(row.frames).toBe(6);
  expect(row.waits).toBe(row.frames);
  expect(row.timer).toBe(row.frames*33);
 }
});
