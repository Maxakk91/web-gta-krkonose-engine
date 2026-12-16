// Fresh touch campaign, skip the prologue, profile the alley and the first
// stretch of the bicycle tutorial. No position or mission state changes.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withSources } from '../port/ts.mjs';
import { startNewGame } from './start-game.mjs';
import { touchRideInput } from './touch-ride-input.mjs';

const [port='5391',label='baseline']=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(label))throw Error('Invalid label');
const dir='artifacts/gameplay-audit/profile-'+label;
mkdirSync(dir,{recursive:true});
const {rideTutorialToJohnsonHouse}=await withSources(load=>load('/tests/browser/introTutorial.ts'));
const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE
 ?{executablePath:process.env.PW_CHROMIUM_EXECUTABLE}:{channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:667,height:375},hasTouch:true,isMobile:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const touch=await touchRideInput(page,dir);
 const session=await page.context().newCDPSession(page);
 const profile=process.argv.includes('--cpu');
 if(profile)await session.send('Profiler.enable');
 await page.goto('http://127.0.0.1:'+Number(port)+'/?touch=1');
 await startNewGame(page,true);
 await page.waitForFunction(()=>window.__game?.missionForProfiling()?.runtime.game.cutscene.running,undefined,{timeout:90000});
 await touch.tap('Skip');
 const info=await page.waitForFunction(()=>{
  const g=window.__game,m=g.missionForProfiling(),r=m.runtime,bike=r.globals.getInt32(240,true);
  if(m.playerControl&&r.game.displayAreaName&&g.sim.money===350&&m.vehicles.entity(bike)?.body.isEnabled()&&g.sim.player.grounded)
   return {bike,at:r.world.vehiclePosition(bike)};
 },undefined,{timeout:90000});
 const {bike,at}=await info.jsonValue();
 // Count separately from timing runs. Instrument the page's Three.js instance
 // even for vehicles created after the sample starts.
 if(process.argv.includes('--count'))await page.evaluate(handle=>{
  let proto=window.__game.missionForProfiling().vehicles.entity(handle).root;
  while(!Object.hasOwn(proto,'getObjectByName'))proto=Object.getPrototypeOf(proto);
  const counts=window.rideCounts={searches:0,nodes:0,matrices:0,engine:0,exhaust:0};
  const find=proto.getObjectByName,visit=proto.getObjectByProperty,update=proto.updateMatrixWorld;
  proto.getObjectByName=function(name){
   counts.searches++;
   if(name==='engine'||name==='exhaust')counts[name]++;
   return find.call(this,name);
  };
  proto.getObjectByProperty=function(prop,value){
   counts.nodes++;
   return visit.call(this,prop,value);
  };
  proto.updateMatrixWorld=function(force){
   counts.matrices++;
   return update.call(this,force);
  };
 },bike);
 const read=()=>page.evaluate(()=>{
  const g=window.__game,s=g.state();
  return {time:performance.now(),ms:g.gameTimeMs(),location:s.player.position,profile:s.frameProfile,
   counts:window.rideCounts,terrain:s.following?.holds,faults:s.subsystemFaults};
 });
 let before;
 const start=async()=>{
  if(profile)await session.send('Profiler.start');
  before=await read();
 };
 const end=async name=>{
  const after=await read();
  if(profile){
   const cpu=await session.send('Profiler.stop');
   writeFileSync(dir+'/'+name+'.cpuprofile',JSON.stringify(cpu.profile));
  }
  const frames=after.profile.frames-before.profile.frames;
  if(frames<=0)throw Error('No frames in '+name);
  const average=(a,b)=>Object.fromEntries(Object.keys(b).filter(k=>typeof b[k]==='number'&&k!=='frames').map(k=>[k,+((b[k]-a[k])/frames).toFixed(3)]));
  const result={frames,wall:Math.round(after.time-before.time),game:after.ms-before.ms,
   perFrame:average(before.profile,after.profile),renderer:average(before.profile.renderSections,after.profile.renderSections),
   callsPerFrame:after.counts&&average(before.counts,after.counts),before,after,errors};
  if(process.argv.includes('--draws'))result.draws=await page.evaluate(async()=>{
   const g=window.__game,view=g.render(),renderer=view.renderer,world=g.terrainForProfiling()?.root;
   const draw=renderer.renderBufferDirect;
   const buckets={},pairs=new Map(),submitted=new Set();
   const names=new Map(world?.children.map((child,i)=>[child,g.terrainForProfiling().parts[i]?.name]));

   let frame=g.state().frameProfile.frames;
   renderer.renderBufferDirect=function(camera,scene,geometry,material,object,group){
    let top=object;
    while(top.parent&&top.parent!==view.scene)top=top.parent;
    if(top===world&&!object.isSkinnedMesh){
     let part=object;
     while(part.parent!==world)part=part.parent;
     const id=[geometry.id,material.id,group?.start].join('/');
     let pair=pairs.get(id);
     if(!pair)pairs.set(id,pair={name:names.get(part),calls:0,transparent:material.transparent});
     pair.calls++;
    }
    const key=top===world?'map':top.name||top.type;
    const bucket=buckets[key]??={calls:0,triangles:0,skinned:0,transparent:0};
    bucket.calls++;
    if(object.isMesh){
     const {start,count}=geometry.drawRange;
     const end=Math.min(start+count,group?group.start+group.count:Infinity,geometry.index?.count??geometry.attributes.position.count);
     bucket.triangles+=Math.max(0,end-Math.max(start,group?.start??0))/3*(object.isInstancedMesh?object.count:1);
    }
    if(object.isSkinnedMesh){bucket.skinned++;submitted.add(object);}
    if(material.transparent)bucket.transparent++;
    return draw.apply(this,arguments);
   };
   try{
    for(let i=0;i<10&&g.state().frameProfile.frames===frame;i++)
     await new Promise(resolve=>requestAnimationFrame(resolve));
   }finally{renderer.renderBufferDirect=draw;}
   // CPU-skin once after the sampled draw, outside the timing window.
   // Check for visible vertices lost to culling, and count meshes fully behind the camera.
   const camera=view.camera,point=camera.position.clone();
   const clip=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
   const skins={eligible:0,submitted:0,behind:0,behindSubmitted:0,missed:0,outsideBound:0};
   view.scene.traverseVisible(mesh=>{
    if(!mesh.isSkinnedMesh||!camera.layers.test(mesh.layers))return;
    const drawn=submitted.has(mesh);
    skins.eligible++;
    if(drawn)skins.submitted++;
    let behind=true,inside=false;
    const sphere=mesh.boundingSphere?.clone().applyMatrix4(mesh.matrixWorld);
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
     const p=mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
     if(sphere&&p.distanceTo(sphere.center)>sphere.radius+.001)skins.outsideBound++;
     const w=clip[3]*p.x+clip[7]*p.y+clip[11]*p.z+clip[15];
     if(w<=0)continue;
     behind=false;
     p.project(camera);
     if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1)inside=true;
    }
    if(behind){skins.behind++;if(drawn)skins.behindSubmitted++;}
    if(inside&&!drawn)skins.missed++;
   });
   return {skins,buckets,repeat:[...pairs.values()].filter(p=>p.calls>1),drawGroups:g.drawGroups(),breakdown:g.drawBreakdown(),groups:g.groupCounts(),potential:g.batchPotential(),
    matrices:g.forcedMatrices(),frames:g.state().frameProfile.frames-frame};
  });
  writeFileSync(dir+'/'+name+'.json',JSON.stringify(result,null,2)+'\n');
  console.log(name,result.frames,result.wall,result.game,JSON.stringify(result.perFrame),JSON.stringify(result.renderer),JSON.stringify(result.callsPerFrame??{}));
  await page.screenshot({path:dir+'/'+name+'.jpg'});
  if(after.faults.length)throw Error(JSON.stringify(after.faults));
 };
 await page.waitForTimeout(1700);
 await start();
 await page.waitForTimeout(9000);
 await end('alley');
 let first,last;
 const done=new Error('done');
 try{
  await rideTutorialToJohnsonHouse(page,bike,at,{...touch,async sampleTutorial(p){
   if(first===undefined){first=p.ms;await start();}
   if(p.ms-first>=20000){
    last=p;
    await end('ride');
    console.log('Reached',p.leg,p.x,p.y,p.riding);
    throw done;
   }
  }});
 }catch(e){if(e!==done)throw e;}
 if(!last?.riding||last.leg<1)throw Error('Did not ride the BMX onto the first street');
 if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();}
