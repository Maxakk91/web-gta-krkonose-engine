import {expect,test} from '@playwright/test';
import turn from '../fixtures/escort-turn.json' with {type:'json'};

// Touch replay 180.850–183.316 s. The car stopped broadside just before
// the first sharp turn. Replay the bicycle track and let the real escort
// controller and chassis choose the car's path. Mirror to test both sides.
// Samples are ms, east, north, forward X/Y, speed and brake state.
for(const side of [1,-1])test('a side escort stays out of the braking rider’s turn, side '+side,async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async({side,turn})=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadFixedWorldCar},{loadWorldRoadMaterials},
   {WorldBike},{WorldCar},{Simulation},{ScriptCarMissions},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/assets/fixedWorldCar.ts',
   '/src/assets/worldRoadMaterials.ts','/src/simulation/WorldBike.ts','/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts',
   '/src/simulation/ScriptCarMissions.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const url=new URL('/play/world/',location.href).href,catalog=await openStaticWorldVehicles(await openStaticWorld(url));
  const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,.5,80).setTranslation(0,-.5,0));
  sim.player.position={x:14,y:1,z:18};
  const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1}),{x:0,y:1,z:10},0);
  const car=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,{modelId:412,primaryColor:53,secondaryColor:0}),
   {x:0,y:1,z:0},await loadWorldRoadMaterials(url),-Math.atan2(side*.9182,.396));
  const ai=new ScriptCarMissions(()=>undefined);
  ai.player=()=>({position:bike.body.translation(),vehicle:bike,velocity:bike.body.linvel()});
  try{
   for(let i=0;i<60;i++){
    car.beforeStep(dt,{x:0,y:0},false);bike.beforeStep(dt);sim.world.step();car.afterStep(dt);bike.afterStep();
   }
   bike.finishEnter();
   const y=bike.body.translation().y;
   car.car.body.setLinvel({x:side*14.4674,y:0,z:-6.5121},true);
   ai.carMission(car,{mission:side===1?29:30,target:bike,cruise:30,style:3});
   let index=0,minDistance=Infinity,contactFrames=0,restarted=false;
   const history=[];
   for(let frame=0;frame*dt*1000<turn.at(-1)![0];frame++){
    const ms=frame*dt*1000;
    while(turn[index+1][0]<=ms)index++;
    const from=turn[index],to=turn[index+1],t=(ms-from[0])/(to[0]-from[0]);
    const [,x,z,fx,fz,speed]=from.map((v,i)=>v+(to[i]-v)*t);
    const a=-Math.atan2(side*fx,fz);
    bike.body.setTranslation({x:side*x,y,z:-z},true);
    bike.body.setRotation({x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)},true);
    bike.body.setLinvel({x:side*fx*speed,y:0,z:-fz*speed},true);
    bike.body.setAngvel({x:0,y:0,z:0},true);
    bike.brake=!!from[6];
    ai.step(dt);car.beforeStep(dt,{x:0,y:0},false);sim.world.step();car.afterStep(dt);
    const p=car.car.body.translation(),u=car.autopilot?.native;
    if(frame%15===0)history.push([frame,p.x,p.z,u?.gas,u?.brake].map(n=>+n.toFixed(2)));
    if(u?.gas>0&&bike.brake)restarted=true;
    if(car.hasBodyContact(bike))contactFrames++;
    minDistance=Math.min(minDistance,Math.hypot(p.x-side*x,p.z+z));
   }
   return {side,minDistance,contactFrames,restarted,history};
  }finally{bike.dispose();car.dispose();sim.dispose();}
 },{turn,side});
 console.log('Recorded corner',JSON.stringify(result));
 expect(result.contactFrames).toBe(0);
 expect(result.restarted).toBe(false);
});
