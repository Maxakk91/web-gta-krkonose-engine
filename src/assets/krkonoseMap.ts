/** Independent geographic input for the Krkonose world. Renderer coordinates: X east, Z south, Y up. */
export type PointXZ = readonly [number, number];
export interface KrkonoseMap {
 roads: readonly (readonly [readonly PointXZ[], number, string, string])[];
 buildings: readonly (readonly [readonly PointXZ[], number, string])[];
 areas: readonly (readonly [readonly PointXZ[], unknown])[];
 spawn: PointXZ;
 heading: number;
 terrain: {origin: PointXZ; step: number; heights: readonly (readonly number[])[]};
}
export function nativePosition(x:number, z:number, height:number):[number,number,number] {
 return [x,-z,height];
}
export function terrainHeight(map:KrkonoseMap,x:number,z:number):number|undefined {
 const {origin,step,heights}=map.terrain;
 if(!(step>0))return undefined;
 const u=(x-origin[0])/step,v=(z-origin[1])/step;
 const i=Math.floor(u),j=Math.floor(v);
 if(i<0||j<0||j>=heights.length-1||i>=heights[j].length-1||i>=heights[j+1].length-1)return undefined;
 const a=heights[j][i],b=heights[j][i+1],c=heights[j+1][i],d=heights[j+1][i+1];
 if(![a,b,c,d].every(Number.isFinite))return undefined;
 const f=u-i,g=v-j;
 return (a*(1-f)+b*f)*(1-g)+(c*(1-f)+d*f)*g;
}
/** Conservative footprint selection: retains buildings intersecting the window even if their centre is outside. */
export function buildingsInRegion(map:KrkonoseMap,x:number,nativeY:number,radius:number) {
 if(![x,nativeY,radius].every(Number.isFinite)||radius<=0)throw new Error('Invalid Krkonose region');
 const z=-nativeY;
 return map.buildings.filter(([polygon])=>{
  if(!polygon.length)return false;
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(const [px,pz] of polygon){minX=Math.min(minX,px);maxX=Math.max(maxX,px);minZ=Math.min(minZ,pz);maxZ=Math.max(maxZ,pz);}
  const dx=Math.max(minX-x,0,x-maxX),dz=Math.max(minZ-z,0,z-maxZ);
  return dx*dx+dz*dz<=radius*radius;
 });
}
