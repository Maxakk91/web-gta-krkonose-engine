import {expect,test,type Page} from '@playwright/test';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
test.setTimeout(100000);

async function alley(page:Page){
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game','Skip'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 return page.getByRole('button',{name:'Enter',exact:true});
}

test('a light backward stick does not cancel the walk to the opening BMX',async({page},info)=>{
 const enter=await alley(page);
 const zone=page.locator('.touch-stick-zone'),area=(await zone.boundingBox())!;
 const travel=Number(await zone.getAttribute('data-travel'));
 const x=area.x+area.width/2,y=area.y+area.height/2;
 const client=await page.context().newCDPSession(page);
 const finger={id:1,x,y:y+travel*.4};
 const box=(await enter.boundingBox())!,tap={id:2,x:box.x+box.width/2,y:box.y+box.height/2};
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});
 await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[finger]});
 await expect(page.locator('.touch-stick')).toBeVisible();
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger,tap]});
 const start=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>ms+750,start);
 await expect(page.locator('.touch-stick')).toBeVisible();
 const walk=await page.evaluate(()=>(window as any).__game.bikeApproach());
 await page.screenshot({path:info.outputPath('light-stick.png')});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 expect(walk?.time).toBeGreaterThan(.5);
 await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike,undefined,{timeout:5000});
});

test('death during the jump onto the BMX aborts entry and restores on-foot collision',async({page},info)=>{
 const enter=await alley(page);
 await enter.tap();
 await page.waitForFunction(()=>(window as any).__game.bikeMount().phase==='mount',undefined,{timeout:5000});
 const start=await page.evaluate(()=>{
  const g=(window as any).__game;
  if(g.sim.playerCollider.isEnabled())throw Error('Expected the mount to own player collision');
  g.sim.killPlayer();
  return g.gameTimeMs();
 });
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>=ms+1100,start);
 const state=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  return {health:g.sim.player.health,mount:g.bikeMount().active,occupied:!!g.fleet().occupiedBike,
   collision:g.sim.playerCollider.isEnabled(),vehicle:w.pedVehicle(1)??-1,entering:w.pedIsGettingIntoCar(1)};
 });
 await page.screenshot({path:info.outputPath('interrupted.png')});
 expect(state).toEqual({health:0,mount:false,occupied:false,collision:true,vehicle:-1,entering:false});
});
