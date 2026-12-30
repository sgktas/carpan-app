import * as THREE from 'three';
import {GUEST,type CityGuest} from '../contract';
import {cellOf,heading,heightOf,rng,warp} from './plan';
import {builder,stepTower} from './shapes';

export type Guest=ReturnType<typeof createGuest>;
/** The building of an address that has no place in the list, where an ordinary block stands otherwise. It has walls of its own, so the city beside it stays as it was built. */
export function createGuest(scene:THREE.Object3D,/** Shared with the city and with every guest: they stay when this one goes. */{facade,bulb,warning}:{facade:THREE.Material;bulb:THREE.BufferGeometry;warning:THREE.Material},{count,counted}:Pick<CityGuest,'count'|'counted'>){
  const c=cellOf(GUEST),[x,z]=warp(c.u,c.v),{loft,geometry}=builder(rng(GUEST)),{top,tip}=stepTower(loft,{x,z,ry:heading(c.u,c.v),id:GUEST,c:'#a88d78'},heightOf(count,counted));
  const group=new THREE.Group(),walls=new THREE.Mesh(geometry(),facade),lamp=new THREE.Mesh(bulb,warning);walls.castShadow=walls.receiveShadow=true;lamp.position.set(x,tip,z);group.add(walls,lamp);for(const part of group.children)part.userData.slot=GUEST;scene.add(group);
  return {group,place:{slot:GUEST,x,z,h:top},/** Takes it out of the city and off the graphics card. */remove(){scene.remove(group);walls.geometry.dispose();}};
}
