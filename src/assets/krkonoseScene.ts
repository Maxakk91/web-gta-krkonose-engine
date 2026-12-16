import {BufferGeometry,Float32BufferAttribute,Mesh,MeshStandardMaterial,Group,Uint32BufferAttribute} from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import {buildingMesh,terrainMesh,type KrkonoseMesh} from './krkonoseGeometry';
import {buildingsInRegion,type KrkonoseMap} from './krkonoseMap';
/** Owns only custom-world resources, leaving the player and vehicle simulation untouched. */
export class KrkonoseScene {
 readonly group=new Group();
 private colliders: RAPIER.Collider[]=[];
 private materials=[new MeshStandardMaterial({color:0x77836b}),new MeshStandardMaterial({color:0xb6a99a})];
 constructor(private world:RAPIER.World,private physics:typeof RAPIER){}
 private add(data:KrkonoseMesh,material:number){
  if(!data.indices.length)return;
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(data.positions,3));
  geometry.setIndex(new Uint32BufferAttribute(data.indices,1));
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,this.materials[material]);mesh.receiveShadow=true;mesh.castShadow=material===1;
  try{const collider=this.world.createCollider(this.physics.ColliderDesc.trimesh(data.positions,data.indices));this.colliders.push(collider);this.group.add(mesh);}
  catch(error){geometry.dispose();throw error;}
 }
 replace(map:KrkonoseMap,x:number,z:number,radius=180){
  this.clear();
  try{
   this.add(terrainMesh(map,x,z,radius+20),0);
   for(const [polygon,height] of buildingsInRegion(map,x,-z,radius)){
    const data=buildingMesh(map,polygon,height);if(data)this.add(data,1);
   }
  }catch(error){this.clear();throw error;}
 }
 clear(){
  for(const collider of this.colliders)this.world.removeCollider(collider,false);
  this.colliders=[];
  for(const child of [...this.group.children]){if(child instanceof Mesh)child.geometry.dispose();this.group.remove(child);}
 }
 dispose(){this.clear();this.group.removeFromParent();for(const material of this.materials)material.dispose();}
}
