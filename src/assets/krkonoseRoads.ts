import {terrainHeight,type KrkonoseMap} from './krkonoseMap';
import type {KrkonoseMesh} from './krkonoseGeometry';
/** Visual road ribbons only: the terrain remains the physical driving surface. */
export function roadMesh(map:KrkonoseMap,x:number,z:number,radius:number):KrkonoseMesh{
 const positions:number[]=[],indices:number[]=[];
 for(const [line,width,type] of map.roads){
  if(type==='water'||type==='river'||type==='stream'||!Number.isFinite(width)||width<=0)continue;
  for(let i=1;i<line.length;i++){
   const [ax,az]=line[i-1],[bx,bz]=line[i];
   if(Math.max(ax,bx)<x-radius||Math.min(ax,bx)>x+radius||Math.max(az,bz)<z-radius||Math.min(az,bz)>z+radius)continue;
   const length=Math.hypot(bx-ax,bz-az);if(length<.01)continue;
   const nx=-(bz-az)/length*width/2,nz=(bx-ax)/length*width/2;
   const steps=Math.ceil(length/Math.max(1,map.terrain.step/2));
   for(let j=0;j<steps;j++){
    const a=j/steps,b=(j+1)/steps;
    const points=[[ax+(bx-ax)*a+nx,az+(bz-az)*a+nz],[ax+(bx-ax)*a-nx,az+(bz-az)*a-nz],[ax+(bx-ax)*b+nx,az+(bz-az)*b+nz],[ax+(bx-ax)*b-nx,az+(bz-az)*b-nz]];
    const heights=points.map(([px,pz])=>terrainHeight(map,px,pz));
    if(heights.some(h=>h===undefined))continue;
    const k=positions.length/3;
    points.forEach(([px,pz],n)=>positions.push(px,heights[n]!+.08,pz));
    indices.push(k,k+1,k+2,k+1,k+3,k+2);
   }
  }
 }
 return {positions:new Float32Array(positions),indices:new Uint32Array(indices)};
}
