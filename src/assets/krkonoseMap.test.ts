import {describe,it,expect} from 'vitest';
import {nativePosition,terrainHeight,buildingsInRegion,type KrkonoseMap} from './krkonoseMap';
const map:KrkonoseMap={roads:[],areas:[],spawn:[0,0],heading:0,terrain:{origin:[0,0],step:10,heights:[[0,10],[20,30]]},buildings:[[[[9,-1],[12,-1],[12,1],[9,1]],5,'near'],[[[100,100],[110,100],[110,110]],5,'far']]};
describe('Krkonose map adapter',()=>{
 it('converts renderer to native coordinates',()=>expect(nativePosition(10,-20,3)).toEqual([10,20,3]));
 it('interpolates terrain',()=>expect(terrainHeight(map,5,5)).toBe(15));
 it('does not invent elevation outside coverage',()=>expect(terrainHeight(map,-1,5)).toBeUndefined());
 it('includes footprints intersecting the streaming radius',()=>expect(buildingsInRegion(map,0,0,10).map(b=>b[2])).toEqual(['near']));
 it('rejects invalid radius',()=>expect(()=>buildingsInRegion(map,0,0,0)).toThrow());
});
