import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
test('a rider can pedal out of both bowls on the return route',async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return Math.abs(p.x-1914)<1&&g.groundAt(1957,1428,17)>0&&g.sim.player.grounded;
 });
 for(const [x,z,rim] of [[1903,1387,1921],[1941,1426,1966]]){
  const bike=await page.evaluate(({x,z})=>(window as any).__game.missionForProfiling().vehicles.create(481,{x,y:-z,z:-100},270),{x,z});
  await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
  await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
  await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
  await page.keyboard.down('KeyW');
  const run=await page.evaluate(async(rim)=>{
   const g=(window as any).__game,start=g.gameTimeMs(),b=g.fleet().occupiedBike;
   // The two starts are staged on the floor. From here only the held
   // accelerator can get the rider up the bank and onto the pavement.
   const step=b.stepUp;
   let largestLift=0,landed=false;
   b.stepUp=(...args:unknown[])=>{
    const old=b.body.translation().y;
    const raised=step.apply(b,args);
    largestLift=Math.max(largestLift,b.body.translation().y-old);
    return raised;
   };
   try{
    while(g.gameTimeMs()-start<5000&&b.occupied){
     const p=b.body.translation(),v=b.body.linvel();
     if(p.x>rim&&p.y>12.8&&!b.airborne&&v.x>1&&Math.abs(v.y)<4){
      landed=true;break;
     }
     await new Promise(requestAnimationFrame);
    }
    return {largestLift,landed,occupied:b.occupied,x:b.body.translation().x};
   }finally{b.stepUp=step;}
  },rim);
  await page.keyboard.up('KeyW');
  expect(run.largestLift,JSON.stringify(run)).toBeLessThanOrEqual(.371);
  expect(run,JSON.stringify(run)).toMatchObject({landed:true,occupied:true});
  await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 }
});

test('a stalled rider can back up from the curved north bank and ride out',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-1914)<1&&g.sim.player.grounded;
 });
 // The north side of the first bowl at 278 s in the cross-ride trace.
 const id=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:1913.25,y:-1381.24,z:-100},270));
 await page.waitForFunction(id=>(window as any).__game.missionForProfiling().vehicles.entity(id)?.body.isEnabled(),id);
 await page.evaluate(id=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,id),id);
 await page.waitForFunction(id=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===id,id);
 // Replay controls at physics boundaries so host load cannot change the
 // turning angle. Leave wheel contacts, sprint energy and gravity live.
 const run=await page.evaluate(async()=>{
  const bike=(window as any).__game.fleet().occupiedBike;
  const before=bike.beforeStep;
  // At 60 Hz turn for one second, reverse for 3.7 seconds, then
  // accelerate straight with seven sprint taps about 180 ms apart.
  const turnEnd=60,launch=turnEnd+222;
  let step=0,landed=false;
  let bank:{x:number}|undefined,floor:{x:number}|undefined;
  bike.beforeStep=function(dt:number,input:object,...args:unknown[]){
   if(step===turnEnd)bank=bike.body.translation();
   if(step===launch)floor=bike.body.translation();
   const reverse=step>=turnEnd&&step<launch;
   const tap=step>=launch&&step<launch+7*11&&(step-launch)%11===0;
   const steer=step<turnEnd?-1:0;
   step++;
   return before.call(this,dt,{...input,steer,brake:false,throttle:reverse?-1:1,
    pedals:{accelerate:+!reverse,reverse:+reverse},sprint:tap,sprintJustPressed:tap},...args);
  };
  try{
   while(step<650&&bike.occupied){
    const at=bike.body.translation();
    if(at.x>1921&&at.y>12.8&&!bike.airborne&&Math.abs(bike.body.linvel().y)<4){landed=true;break;}
    await new Promise(requestAnimationFrame);
   }
   return {bank,floor,exit:bike.body.translation(),mounted:bike.occupied,landed};
  }finally{bike.beforeStep=before;}
 });
 console.log('Bank recovery',JSON.stringify(run));
 expect(run.bank?.x).toBeCloseTo(1913,0);
 expect(run.floor?.x).toBeLessThan(1906);
 expect(run).toMatchObject({landed:true,mounted:true});
});
