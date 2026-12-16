import {test,expect} from '@playwright/test';

test('a parked car survives the opening alley approach band, then retires off screen',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all([
   '/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(/* @vite-ignore */ path)));
  await RAPIER.init();
  const sim=new Simulation(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(2200,23.5,1200));
  sim.respawn={x:2239.367,y:24.05,z:1261.939};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,new THREE.Scene(),await loadWorldRoadMaterials(base),undefined,base);
  let now=0;
  const id='alley';
  fleet.setGenerators([{id,source:'alley.ipl',sourceIndex:0,position:[2134.79,-1140.93,24],angle:0,modelId:549,
   primaryColor:-1,secondaryColor:-1,flags:0,alarmChance:0,doorLockChance:0,minDelay:0,maxDelay:0}]);
  const update=async()=>{
   fleet.update(now+=134);
   while(fleet.busy)await new Promise(r=>setTimeout(r,1));
   return fleet.carById(id);
  };
  try{
   await fleet.catalogReady;
   const original=await update();
   if(!original)throw Error('Missing original car');
   // Keep the player still through several passes after the start window.
   fleet.closeCounter=0;
   let replaced=0;
   for(let i=0;i<12;i++)if(await update()!==original)replaced++;
   const inBand={replaced,disposed:original.disposed};
   // Approach, back out across the edge, then leave the area.
   sim.player.position.x-=18;
   await update();
   sim.player.position.x+=20;
   const edge=await update()===original;
   sim.player.position.x+=60;
   fleet.canChangePopulation=()=>false;
   const visible=await update()===original;
   fleet.canChangePopulation=()=>true;
   const retired=await update()===undefined&&original.disposed;
   sim.player.position.x=2239.367;
   const next=await update();
   return {inBand,edge,visible,retired,recreated:!!next&&next!==original};
  }finally{fleet.dispose();sim.dispose();}
 });
 expect(result).toEqual({inBand:{replaced:0,disposed:false},edge:true,visible:true,retired:true,recreated:true});
});
