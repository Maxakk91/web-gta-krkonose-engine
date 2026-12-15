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
