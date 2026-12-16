import {test,expect} from '@playwright/test';
test.use({isMobile:true,hasTouch:true,viewport:{width:667,height:375}});
// Mount with touch in the actual tutorial, then feed identical key presses
// at fixed animation timestamps, independent of the host display rate.
for(const hz of [20,30,60,120])test('opening BMX accelerates and brakes at '+hz+' Hz',async({page},info)=>{
 test.setTimeout(120000);
 await page.goto('/?campaign');
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 for(const name of ['Start Game','New Game','Start new game','Skip'])await button(name).tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 await button('Enter').tap();
 await button('Arrows').tap();
 await page.waitForFunction(()=>{
  const b=(window as any).__game.fleet().occupiedBike;
  return b?.audio.driveOnGround>0&&Math.abs(b.speed())<.3;
 });
 const rows=await page.evaluate(async hz=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,c=g.pedestrians();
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
   const key=(code:string,down:boolean)=>document.body.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key:code.slice(-1).toLowerCase(),bubbles:true}));
   const start=g.gameTimeMs(),tick=g.state().tick,frame=g.gameFrame(),p=b.body.translation(),before=c.clock;
   let upward=0;
   const read=()=>{
    const q=b.body.translation();
    return {steer:b.rawSteer,tick:g.state().tick-tick,frame:g.gameFrame()-frame,ms:g.gameTimeMs()-start,ped:(c.clock-before)*1000,travel:Math.hypot(q.x-p.x,q.z-p.z),speed:b.speed(),upward,occupied:b.occupied,health:g.sim.player.health};
   };
   const series=[read()];
   // Accelerate for 1.5 seconds and brake for half a second.
   key('KeyW',true);
   for(let i=1;i<=hz*2;i++){
    draw(1000/hz);
    upward=Math.max(upward,b.body.linvel().y);
    if(i===1.5*hz){key('KeyW',false);key('KeyS',true);series.push(read());}
   }
   key('KeyS',false);
   series.push(read());
   // Both edges land between draws. Apply one steering step even when
   // the first draw has zero (120 Hz) or three (20 Hz) physics steps.
   key('ArrowRight',true);
   key('ArrowRight',false);
   for(let i=0;i<hz/10;i++)draw(1000/hz);
   series.push(read());
   return series;
  }finally{
   window.requestAnimationFrame=request;
   for(const callback of queue)request(callback);
  }
 },hz);
 console.log('cadence',hz,JSON.stringify(rows));
 await page.screenshot({path:info.outputPath('ride.png')});
 const [,fast,braking,turn]=rows;
 expect(turn.tick).toBe(126);
 expect(turn.steer).toBeCloseTo((1/6)*(5/6)**5,6);
 expect(fast).toMatchObject({tick:90,frame:45,ms:1500,occupied:true,health:100});
 expect(braking).toMatchObject({tick:120,frame:60,ms:2000,occupied:true,health:100});
 for(const sample of [fast,braking])expect(Math.abs(sample.ped-sample.ms)).toBeLessThan(2);
 // Allow for the small roll while the bike settles on the alley slope.
 expect(Math.abs(fast.travel-14.36)).toBeLessThan(.5);
 expect(Math.abs(braking.travel-20.23)).toBeLessThan(.5);
 // The two level alley meshes meet immediately before braking.
 // Their overlapping edges used to kick the front wheel up at 3.2 m/s.
 expect(fast.upward).toBeLessThan(1);
 expect(fast.speed).toBeGreaterThan(16);
 expect(braking.speed).toBeGreaterThan(6);
 expect(braking.speed).toBeLessThan(9);
});
