import {ShapeUtils,Vector2} from 'three';
import {terrainHeight,type KrkonoseMap,type PointXZ} from './krkonoseMap';
export interface KrkonoseMesh {positions:Float32Array;indices:Uint32Array}
function mesh(p:number[],i:number[]):KrkonoseMesh{return {positions:new Float32Array(p),indices:new Uint32Array(i)};}
/** Renderer-space geometry; same indexed triangles can be used for a Rapier trimesh. */
export function buildingMesh(map:KrkonoseMap,footprint:readonly PointXZ[],height:number):KrkonoseMesh|undefined {
 const ring=footprint.filter((p,i)=>i===0||p[0]!==footprint[i-1][0]||p[1]!==footprint[i-1][1]);
 if(ring.length>1&&ring[0][0]===ring[ring.length-1][0]&&ring[0][1]===ring[ring.length-1][1])ring.pop();
 if(ring.length<3||!Number.isFinite(height)||height<=0)return;
 const levels=ring.map(([x,z])=>terrainHeight(map,x,z));
 if(levels.some(y=>y===undefined))return;
 const base=Math.min(...levels as number[]),top=Math.max(...levels as number[])+height,n=ring.length;
 const area=ring.reduce((s,[x,z],i)=>{const [a,b]=ring[(i+1)%n];return s+x*b-a*z;},0);
 if(Math.abs(area)<1e-6)return;
 if(area<0)ring.reverse();
 const p:number[]=[],idx:number[]=[];
 for(const y of [base,top])for(const [x,z] of ring)p.push(x,y,z);
 for(let i=0;i<n;i++){const j=(i+1)%n;idx.push(i,n+i,j,j,n+i,n+j);}
 for(const [a,b,c] of ShapeUtils.triangulateShape(ring.map(([x,z])=>new Vector2(x,z)),[])){
  const cross=(ring[b][0]-ring[a][0])*(ring[c][1]-ring[a][1])-(ring[b][1]-ring[a][1])*(ring[c][0]-ring[a][0]);
  if(cross>0)idx.push(n+a,n+c,n+b);else idx.push(n+a,n+b,n+c);
 }
 return mesh(p,idx);
}
/** Generate a bounded grid window, skipping cells with missing samples. */
export function terrainMesh(map:KrkonoseMap,x:number,z:number,radius:number):KrkonoseMesh {
 const {origin,step,heights}=map.terrain,p:number[]=[],idx:number[]=[];
 if(![x,z,radius,step].every(Number.isFinite)||radius<=0||step<=0)return mesh(p,idx);
 const j0=Math.max(0,Math.floor((z-radius-origin[1])/step)),j1=Math.min(heights.length-2,Math.floor((z+radius-origin[1])/step));
 for(let j=j0;j<=j1;j++){
  const i0=Math.max(0,Math.floor((x-radius-origin[0])/step)),i1=Math.min(heights[j].length-2,heights[j+1].length-2,Math.floor((x+radius-origin[0])/step));
  for(let i=i0;i<=i1;i++){
   const h=[heights[j][i],heights[j][i+1],heights[j+1][i],heights[j+1][i+1]];
   if(!h.every(Number.isFinite))continue;
   const a=origin[0]+i*step,b=origin[1]+j*step,k=p.length/3;
   p.push(a,h[0],b,a+step,h[1],b,a,h[2],b+step,a+step,h[3],b+step);
   idx.push(k,k+2,k+1,k+1,k+2,k+3);
  }
 }
 return mesh(p,idx);
}
