import {test,expect} from '@playwright/test';

test('a BMX can pass the oncoming car from the return ride with early steering',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadFixedWorldCar},
   {loadWorldRoadMaterials},{WorldBike},{WorldCar},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/assets/fixedWorldCar.ts','/src/assets/worldRoadMaterials.ts','/src/simulation/WorldBike.ts',
   '/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base)),road=await loadWorldRoadMaterials(base);
  const load={primaryColor:-1,secondaryColor:-1};
  // Model 405, touch-first-ride-flow at 229066–229866 ms, in the initial rider's
  // frame. Replay only the car's path so both riders see identical braking.
  const poses=[
   [0,-2.529,-12.504,-2.720],[6,-2.049,-11.566,-2.695],[14,-1.536,-10.605,-2.674],
   [20,-1.266,-10.111,-2.663],[28,-1.019,-9.666,-2.654],[34,-.913,-9.474,-2.650],
   [42,-.904,-9.463,-2.648],[48,-.927,-9.509,-2.648],
  ];
  async function ride(turnFrames:number){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50).setTranslation(0,-.5,0));
   sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
   const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:481,...load}),{x:0,y:1,z:0},0,road);
   const car=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,{modelId:405,...load}),
    {x:poses[0][1],y:1.3,z:poses[0][2]},road,poses[0][3]);
   try{
    for(let i=0;i<120;i++){
     if(i===60)bike.finishEnter();
     car.beforeStep(dt,{x:0,y:0},false);bike.beforeStep(dt);sim.world.step();
     car.afterStep(dt);bike.afterStep();bike.update(1);
    }
    const body=car.car.body,y=body.translation().y;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
    bike.body.setLinvel({x:0,y:0,z:-8.15},true);
    let contacts=0;
    for(let frame=1;frame<=120;frame++){
     if(frame<=48){
      const k=poses.findIndex(([t])=>t>=frame),a=poses[k-1],b=poses[k];
      const mix=(i:number)=>a[i]+(b[i]-a[i])*(frame-a[0])/(b[0]-a[0]);
      const yaw=mix(3);
      body.setNextKinematicTranslation({x:mix(1),y,z:mix(2)});
      body.setNextKinematicRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)});
     }
     const steer=frame<=turnFrames?1:frame<=2*turnFrames?-1:0;
     bike.beforeStep(dt,{throttle:1,steer,brake:false});sim.world.step();bike.afterStep();bike.update(1);
     if(bike.hasBodyContact(car))contacts++;
    }
    const p=bike.body.translation();
    return {contacts,travel:-p.z,side:p.x,mounted:bike.occupied};
   }finally{bike.dispose();car.dispose();sim.dispose();}
  }
  return {straight:await ride(0),brief:await ride(14),pass:await ride(18),long:await ride(22)};
 });
 console.log('return traffic',JSON.stringify(result));
 expect(result.straight.contacts).toBeGreaterThan(0);
 expect(result.brief.contacts).toBeLessThan(result.straight.contacts);
 for(const ride of [result.brief,result.pass,result.long]){
  expect(ride.mounted).toBe(true);
  expect(ride.travel).toBeGreaterThan(14);
  expect(Math.abs(ride.side)).toBeLessThan(5.4);
 }
 expect(result.pass.contacts).toBe(0);
 expect(result.long.contacts).toBe(0);
});
