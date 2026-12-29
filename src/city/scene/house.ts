import * as THREE from 'three';
import {HOUSE} from '../contract';
import {instances,loose} from './buildings';
import {C,type Stage} from './look';
import {cellOf,heading,rng,warp} from './plan';

export type House=ReturnType<typeof createHouse>;
/** The reader's own house with its garden, in the place of one ordinary block. It is larger on a phone, where the city is seen from farther away. */
export function createHouse({scene,phone,trash}:Pick<Stage,'scene'|'phone'|'trash'>,tree:{crown:THREE.BufferGeometry;leaf:THREE.Material;stem:THREE.BufferGeometry;bark:THREE.Material}){
  const c=cellOf(HOUSE),v=c.v-(phone?.75:.35),[x,z]=warp(c.u,v),size=phone?1.3:1.08,W=4.7,D=3.3,H=2.75,RISE=1.75,group=new THREE.Group();group.position.set(x,0,z);group.rotation.y=heading(c.u,v);
  const box=(w:number,h:number,d:number,px:number,py:number,pz:number)=>new THREE.BoxGeometry(w,h,d).translate(px,py,pz),paint=(color:string,roughness=.85)=>new THREE.MeshStandardMaterial({color,roughness});
  const glass=new THREE.MeshStandardMaterial({color:'#26364a',roughness:.15,metalness:.2,emissive:'#ffb35c'}),lantern=new THREE.MeshBasicMaterial({color:'#ffd9a0'});
  const put=(g:THREE.BufferGeometry,m:THREE.Material,k=size)=>{const mesh=new THREE.Mesh(g.scale(k,k,k),m);mesh.castShadow=mesh.receiveShadow=true;mesh.userData.slot=HOUSE;group.add(mesh);return mesh;};

  const side=new THREE.Shape();side.moveTo(-D/2,0);side.lineTo(D/2,0);side.lineTo(D/2,H);side.lineTo(0,H+RISE);side.lineTo(-D/2,H);side.closePath();
  put(new THREE.ExtrudeGeometry(side,{depth:W,bevelEnabled:false}).translate(0,0,-W/2).rotateY(Math.PI/2),paint('#f1e9dc'));
  const slope=Math.atan2(RISE,D/2),long=Math.hypot(RISE,D/2)+.42,half=(turn:number)=>loose(new THREE.BoxGeometry(W+.6,.14,long).translate(0,.07,long/2-.02),...Array.from({length:7},(_,k)=>new THREE.BoxGeometry(W+.64,.05,.09).translate(0,.16,(k+.55)*long/7))).rotateX(slope).rotateY(turn).translate(0,H+RISE,0);
  put(loose(half(0),half(Math.PI)),paint('#566c86'));put(loose(box(.6,1.5,.6,1.35,H+RISE*.75,-.55),box(.74,.14,.74,1.35,H+RISE*.75+.78,-.55)),paint('#b98a72'));

  const frames=[box(1.02,1.98,.12,0,.99,D/2+.03),box(1.9,.1,1,0,2.2,D/2+.5)],panes:THREE.BufferGeometry[]=[];
  for(const s of [-1,1]){
    const px=s*1.45;frames.push(box(1.25,1.35,.1,px,1.45,D/2+.03),box(1.39,.09,.24,px,.775,D/2+.1),box(.1,2.15,.1,s*.85,1.08,D/2+.92));for(const q of [-1,1])panes.push(box(.475,1.15,.06,px+q*.2725,1.45,D/2+.08));
    for(const [py,w,h] of [[1.45,1.1,1.1],[3.15,.6,.7]]){frames.push(box(.1,h+.18,w+.18,s*(W/2+.03),py,0));panes.push(box(.06,h,w,s*(W/2+.08),py,0));}
  }
  put(loose(...frames),paint('#fbf8f2',.6));put(loose(...panes),glass);put(box(.8,1.8,.08,0,.9,D/2+.1),paint('#5d3a26',.6));

  /* The garden reaches to the edges of the block, whatever the size of the house. */
  const wide=(c.u1-c.u0)/2-.25,front=c.v1-v-.25,back=c.v0-v+.25,door=size*D/2,deep=front-back,middle=(front+back)/2;
  put(box(wide*2+.4,.06,deep+.4,0,.03,middle),paint('#66803f',1),1);put(loose(box(1.9*size,.16,1.05*size,0,.08,door+.5*size),box(1.05,.1,front-door+.25,0,.05,(front+door)/2+.1)),paint('#d8cfbf'),1);
  put(loose(...[-1,1].flatMap(s=>[box(wide-.7,.55,.4,s*(wide+.7)/2,.27,front),box(.4,.55,deep,s*wide,.27,middle)])),paint('#4b6b35',1),1);
  put(new THREE.CylinderGeometry(.05,.07,1.5,8).translate(1.05,.75,front-.5),paint('#3c4148',.5),1);put(new THREE.SphereGeometry(.17,14,10).translate(1.05,1.6,front-.5),lantern,1);
  const r=rng(40),plants=[[-wide+.75,back+.7,1.05],[wide-.75,back+.7,1.2],[-wide+.85,front-.95,.62],[wide-.8,front-1,.55]],stand=([px,pz,s]:number[],o:THREE.Object3D)=>{o.position.set(px,0,pz);o.scale.setScalar(s);o.rotation.y=px*3;};
  for(const k of [instances({scene:group},tree.crown,tree.leaf,plants,(p,o,m,n)=>{stand(p,o);m.setColorAt(n,C().setHSL(.21+r()*.08,.3+r()*.16,.13+r()*.08));}),instances({scene:group},tree.stem,tree.bark,plants,stand)])k.userData.slot=HOUSE;
  scene.add(group);trash.push(glass,lantern);
  return {group,/** The windows light up in the evening, and brighter when a payment arrives. */step(night:number,glow:number){glass.emissiveIntensity=Math.max(0,night-.25)*1.05+glow*2.2;lantern.color.set('#ffd9a0').multiplyScalar(.6+night*2);}};
}
/** Where its name stands, also before it is built. */
export function housePlace(phone:boolean){const c=cellOf(HOUSE),[x,z]=warp(c.u,c.v-(phone?.75:.35));return {slot:HOUSE,x,z,h:4.5*(phone?1.3:1.08)+.5};}
