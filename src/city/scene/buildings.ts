import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GUEST,HOUSE as OWN,type CityBuilding,type CityGuest,type Counted} from '../contract';
import {splice,type Kit} from './assets';
import {createGuest,type Guest} from './guest';
import {createHouse,housePlace,type House} from './house';
import {C,NOISE,facadeMaterial,type Stage} from './look';
import {HOUSES,PARKS,TAU,TOWERS,UEND,UL,UW,V,VEND,VL,VW,cell,cellOf,clamp,fbm,front,hash,heading,heightOf,hill,lerp,n2,outRoad,pick,rng,shore,towerOf,warp,type Cell,type Random} from './plan';
import {LED,at,builder,parapet,rect,round,stepTower,type P2,type Ring,type Style,type Tower} from './shapes';

/** A tree: place, size and, on a hill, the height of the ground. */
type Tree=[number,number,number,number?];
type InstanceOptions={cast?:boolean};
export type Place={slot:number;x:number;z:number;h:number};
export const FONT="'Geist Variable','Segoe UI',sans-serif";

/** Draws one shape many times. */
export function instances<T>({scene}:{scene:THREE.Object3D},g:THREE.BufferGeometry,m:THREE.Material,list:readonly T[],put:(item:T,o:THREE.Object3D,k:THREE.InstancedMesh,n:number)=>void,options:InstanceOptions={}){
  const k=new THREE.InstancedMesh(g,m,list.length),o=new THREE.Object3D();
  list.forEach((item,n)=>{o.position.set(0,0,0);o.rotation.set(0,0,0);o.scale.setScalar(1);put(item,o,k,n);o.updateMatrix();k.setMatrixAt(n,o.matrix);});k.castShadow=options.cast??true;k.receiveShadow=true;scene.add(k);return k;
}
export const loose=(...list:THREE.BufferGeometry[])=>mergeGeometries(list.map(g=>g.index?g.toNonIndexed():g));

const quad=(u0:number,u1:number,v0:number,v1:number):Ring=>[warp(u0,v0),warp(u1,v0),warp(u1,v1),warp(u0,v1)];

const GLASS=['#7f9db8','#8fa7ad','#a9937a','#6f8797','#93a9bf','#b3a48f'],STONE=['#cfc6b6','#b9ad9c','#d8d3ca','#a88d78','#c2b8ae','#9d7a66'],HOUSE=['#d9cfc0','#c9b9a6','#e2ded6','#b98d74','#cdbfb1'],TILE=['#8a4a38','#7a4334','#5d5f66','#94553d'];
type Shape='twist'|'step'|'twin'|'taper'|'wedge'|'bullet'|'lens'|'block';
/** The shape belongs to the tower place, so an address that keeps its slot keeps its building. */
const SHAPES:Shape[]=['twist','step','twin','taper','bullet','wedge','lens','step','twin','block','lens','taper','wedge','bullet','block','step','lens','block'];

export type City=ReturnType<typeof createBuildings>;
export function createBuildings(stage:Stage,kit:Kit,options:{buildings:readonly CityBuilding[];counted:Counted|null;signOf(building:CityBuilding):{name:string;note:string|null}|null;marked:readonly number[];followed:ReadonlySet<string>;calm:boolean}){
  const {scene,U,lite,phone,hourly,trash,camera}=stage,R=rng(77),r1=rng(4242),B=builder(R),{loft}=B,bySlot=new Map(options.buildings.map(b=>[b.slot,b]));
  const beacons:THREE.Vector3[]=[],trees:Tree[]=[],places:Place[]=[],props:THREE.Object3D[]=[];
  const box=(x:number,z:number,ry:number,w:number,d:number,y0:number,y1:number,o:Style={})=>loft([at(x,z,ry,rect(w,d)),at(x,z,ry,rect(w,d))],[y0,y1],o);
  function roofKit(x:number,z:number,ry:number,w:number,d:number,y:number,r:Random){box(x,z,ry,w,d,y,y+.02,{cap:false});const n=1+Math.floor(r()*3);for(let k=0;k<n;k++){const a=(r()-.5)*w*.5,b=(r()-.5)*d*.5,c=Math.cos(ry),s=Math.sin(ry);box(x+a*c+b*s,z-a*s+b*c,ry,.6+r()*w*.22,.6+r()*d*.22,y,y+.35+r()*.6,{c:pick(['#8b8f94','#a7a49e','#74787d'],r),roof:'#7d7f82'});}}
  const mast=(x:number,y:number,z:number)=>{beacons.push(V(x,y,z));};
  const shapes:Record<Shape,(b:Tower,h:number)=>number>={
    twist(b,h){const n=lite?26:46,S=round(7,7,30,3.4),rs:Ring[]=[],ys:number[]=[];for(let k=0;k<=n;k++){const t=k/n;rs.push(at(b.x,b.z,b.ry,S,1-.42*t*t,t*1.75));ys.push(h*t);}loft(rs,ys,{style:0,c:'#8fb0c9',id:b.id,smooth:true});loft([rs[n],at(b.x,b.z,b.ry,S,.42,1.75)],[h,h+2.2],{style:LED,id:b.id,smooth:true});return h+2.2;},
    step(b,h){const {top,tip}=stepTower(loft,b,h);mast(b.x,tip,b.z);return top;},
    twin(b,h){const c=Math.cos(b.ry),s=Math.sin(b.ry);for(const q of [-1,1]){const x=b.x+q*2.45*c,z=b.z-q*2.45*s,r=at(x,z,b.ry,round(3.7,5.6,26,5)),k=q<0?h:h*.9;loft([r,r],[0,k],{style:0,c:b.c,id:b.id,smooth:true});parapet(loft,r,k,'#dfe6ec',b.id,true);roofKit(x,z,b.ry,2.6,3.6,k,r1);}box(b.x,b.z,b.ry,2.6,1.7,h*.56,h*.56+1.8,{style:0,c:b.c,id:b.id});return h;},
    taper(b,h){const S=rect(7,7,1.1);loft([at(b.x,b.z,b.ry,S),at(b.x,b.z,b.ry,S,.2)],[0,h*1.12],{style:0,c:b.c,id:b.id});loft([at(b.x,b.z,b.ry,S,.2),at(b.x,b.z,b.ry,S,.03)],[h*1.12,h*1.12+3],{style:LED,id:b.id});mast(b.x,h*1.12+3.1,b.z);return h*1.12+2;},
    wedge(b,h){const r=at(b.x,b.z,b.ry,rect(6.6,6.6)),c=Math.cos(b.ry),s=Math.sin(b.ry),top=(q:P2)=>h+((q[0]-b.x)*c-(q[1]-b.z)*s)*.95;loft([r,r],[0,top],{style:1,c:b.c,id:b.id,roof:'#9fb4c6'});return h+3.2;},
    bullet(b,h){const n=24,S=round(6.2,6.2,36),rs:Ring[]=[],ys:number[]=[];for(let k=0;k<=n;k++){const t=k/n;rs.push(at(b.x,b.z,b.ry,S,Math.max(.04,(.86+.42*t)*Math.sqrt(Math.max(0,1-Math.pow(t,3.6)))),0));ys.push(h*t);}loft(rs,ys,{style:0,c:b.c,id:b.id,smooth:true});return h;},
    lens(b,h){const S:Ring=[...Array(14)].map((_,k):P2=>{const t=k/13*2-1;return [t*4,-1.9*(1-t*t)-.35];}).concat([...Array(14)].map((_,k):P2=>{const t=1-k/13*2;return [t*4,1.9*(1-t*t)+.35];})),r=at(b.x,b.z,b.ry+.5,S);loft([r,r],[0,h],{style:0,c:b.c,id:b.id});parapet(loft,r,h,'#e4e9ee',b.id,true);return h;},
    block(b,h){const r=at(b.x,b.z,b.ry,rect(6.4,7));loft([r,r],[0,h],{style:2,c:b.c,id:b.id});parapet(loft,r,h,'#d5cbbb');box(b.x,b.z,b.ry,3.6,4,h,h+2.6,{style:2,c:b.c,id:b.id});roofKit(b.x,b.z,b.ry,3,3,h+2.6,r1);return h+2.6;},
  };

  /* Towers. A place without a building stays an empty lot. */
  const slotAt=new Map(options.buildings.filter(b=>b.slot>2).map(b=>[towerOf(b.slot),b]));
  SHAPES.forEach((shape,k)=>{
    const c=TOWERS[k],b=slotAt.get(k),[x,z]=warp(c.u,c.v),ry=heading(c.u,c.v),id=b?.slot??-1,trees0=trees.length,beacons0=beacons.length;B.quietly(!b);
    const colour=pick(shape==='step'||shape==='block'||shape==='wedge'?STONE:GLASS,r1),h=shapes[shape]({x,z,ry,id,c:colour},heightOf(b?.count??null,options.counted)*(.94+r1()*.12));
    const p=quad(c.u0+.3,c.u1-.3,c.v0+.3,c.v1-.3);if(k%3){loft([p,p],[0,2.7],{style:4,c:pick(STONE,r1),id});parapet(loft,p,2.7,'#cfc8bc');}else for(let q=0;q<9;q++){const a=r1()*TAU;trees.push([c.u+Math.cos(a)*5.2,c.v+Math.sin(a)*4.9,.55+r1()*.3]);}
    B.quietly(false);if(b)places.push({slot:b.slot,x,z,h});else{trees.length=trees0;beacons.length=beacons0;}
  });

  /* The mint with its coin, and the arch by the sea. */
  const marble=new THREE.MeshStandardMaterial({color:'#d9d2c5',roughness:.6}),steel=new THREE.MeshStandardMaterial({color:'#dfe4ea',roughness:.16,metalness:.95}),gold=new THREE.MeshStandardMaterial({color:'#e0a93e',roughness:.24,metalness:1});
  const solid=(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,o:{slot?:number;ry?:number}={})=>{const k=new THREE.Mesh(g,m);k.position.set(x,y,z);k.castShadow=k.receiveShadow=true;if(o.slot!==undefined){k.userData.slot=o.slot;props.push(k);}if(o.ry)k.rotation.y=o.ry;scene.add(k);return k;};
  const coin=new THREE.Group(),coinFaces:THREE.MeshStandardMaterial[]=[];
  {const c=cellOf(0),[x,z]=warp(c.u,c.v),P:THREE.BufferGeometry[]=[];for(let k=0;k<4;k++)P.push(new THREE.CylinderGeometry(4.7-k*.22,4.7-k*.22,.18,64).translate(0,.09+k*.18,0));P.push(new THREE.CylinderGeometry(2.9,2.9,3.2,48).translate(0,2.3,0));for(let k=0;k<24;k++){const a=k/24*TAU;P.push(new THREE.CylinderGeometry(.15,.18,3,12).translate(Math.cos(a)*3.7,2.2,Math.sin(a)*3.7));}
    P.push(new THREE.CylinderGeometry(4.1,4,.42,64).translate(0,3.9,0),new THREE.CylinderGeometry(4.25,4.1,.14,64).translate(0,4.18,0),new THREE.CylinderGeometry(2.75,2.85,1.5,48).translate(0,4.95,0));for(let k=0;k<20;k++){const a=(k+.5)/20*TAU;P.push(new THREE.CylinderGeometry(.09,.1,1.3,8).translate(Math.cos(a)*2.95,4.95,Math.sin(a)*2.95));}P.push(new THREE.CylinderGeometry(3.1,2.95,.2,48).translate(0,5.75,0),new THREE.CylinderGeometry(.45,.5,.8,20).translate(0,8.35,0));
    solid(mergeGeometries(P),marble,x,0,z,{slot:0});const ribs:THREE.BufferGeometry[]=[new THREE.SphereGeometry(2.75,48,20,0,TAU,0,Math.PI/2).scale(1,.86,1)];for(let k=0;k<16;k++)ribs.push(new THREE.TorusGeometry(2.77,.05,6,24,Math.PI/2).scale(1,.86,1).rotateY(k/16*TAU));solid(mergeGeometries(ribs),new THREE.MeshStandardMaterial({color:'#4b6d74',roughness:.42,metalness:.55}),x,5.8,z,{slot:0});places.push({slot:0,x,z,h:10.6});
    const f=document.createElement('canvas');f.width=f.height=256;const g=f.getContext('2d')!;g.fillStyle='#808080';g.fillRect(0,0,256,256);g.strokeStyle='#fff';g.lineWidth=12;g.beginPath();g.arc(128,128,104,0,7);g.stroke();g.fillStyle='#fff';g.font=`700 150px ${FONT}`;g.textAlign='center';g.textBaseline='middle';g.fillText('$',128,138);
    const t=new THREE.CanvasTexture(f),t2=t.clone();t2.center.set(.5,.5);t2.rotation=Math.PI;const side=(q:THREE.Texture)=>{const m=gold.clone();m.bumpMap=q;m.bumpScale=6;coinFaces.push(m);return m;},m=new THREE.Mesh(new THREE.CylinderGeometry(1.15,1.15,.2,56),[gold,side(t),side(t2)]);m.rotation.z=Math.PI/2;m.castShadow=true;coin.add(m);coin.position.set(x,9.95,z);scene.add(coin);}
  {const c=cell(4,5),[x,z]=warp(c.u,c.v);solid(loose(new THREE.TorusGeometry(2.6,.2,10,56).rotateX(Math.PI/2).translate(0,.24,0),new THREE.CylinderGeometry(.35,.5,1.3,20).translate(0,.65,0),new THREE.CylinderGeometry(1.05,.3,.25,28).translate(0,1.3,0)),marble,x,0,z);const w=new THREE.Mesh(new THREE.CircleGeometry(2.6,48).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({color:'#29434d',roughness:.05,metalness:.6}));w.position.set(x,.27,z);scene.add(w);for(let k=0;k<22;k++){const a=k/22*TAU;if(Math.abs(Math.sin(a))>.35)trees.push([c.u+Math.cos(a)*4.4,c.v+Math.sin(a)*4.3,.6]);}}
  {const [x,z]=warp(-31,52),pts:THREE.Vector3[]=[];for(let k=0;k<=60;k++){const t=k/60*2-1;pts.push(V(t*7.2,16.5*(1-(Math.cosh(t*2.3)-1)/(Math.cosh(2.3)-1)),0));}const cv=new THREE.CatmullRomCurve3(pts),g=new THREE.TubeGeometry(cv,96,1,3,false),p=g.attributes.position;for(let k=0;k<p.count;k++){const t=Math.floor(k/4)/96,s=lerp(1.25,.5,Math.sin(t*Math.PI)),q=cv.getPointAt(t);p.setXYZ(k,q.x+(p.getX(k)-q.x)*s,q.y+(p.getY(k)-q.y)*s,p.getZ(k)*s);}g.computeVertexNormals();
    solid(g,steel,x,0,z,{slot:2,ry:.35});places.push({slot:2,x,z,h:17.4});for(let k=0;k<70;k++){const u=-43+R()*24,v=43+R()*22;if(shore(u,v)>2.2&&Math.hypot(u+31,v-52)>5)trees.push([u,v,.75+R()*.5]);}}

  /* Hill houses, trees and street lamps. */
  const house=(u:number,v:number,y:number,r:Random)=>{const [x,z]=warp(u,v),ry=heading(u,v)+(r()-.5)*.5,w=1.8+r(),d=1.6+r()*.7,h=1.1+r()*.8,c=pick(HOUSE,r);loft([at(x,z,ry,rect(w,d)),at(x,z,ry,rect(w,d))],[y-1,y+h],{style:2,c,cap:false,base:y-1.4});loft([at(x,z,ry,rect(w*1.12,d*1.14)),at(x,z,ry,rect(w*.5,d*.04))],[y+h,y+h+.75],{c:pick(TILE,r)});};
  {const r=rng(9);for(let k=0;k<(lite?130:260);k++){const right=r()<.5,u=right?108+r()*42:-50+r()*160,v=right?-60+r()*90:-70-r()*52;if(shore(u,v)<6)continue;if(VL.some((l,q)=>Math.abs(v-l)<VW[q]+1.7)&&u<UEND+2&&u>95)continue;if(UL.some((l,q)=>Math.abs(u-l)<UW[q]+1.7)&&v>VEND-2)continue;house(u,v,hill(u,v),r);}
    let n=0;while(n<(lite?1300:5600)){const u=-62+r()*270,v=-205+r()*245;if(u<107&&v>-66)continue;if(shore(u,v)<2.5||(v>VEND-3&&UL.some((l,q)=>Math.abs(u-l)<UW[q]+1.2))||(u<UEND+3&&VL.some((l,q)=>Math.abs(v-l)<VW[q]+1.2)))continue;if(fbm(u*.05,v*.05)<.38+r()*.12)continue;trees.push([u,v,.45+r()*.7,hill(u,v)-.1]);n++;}}
  for(const c of PARKS)for(let k=0;k<34;k++){const u=lerp(c.u0,c.u1,R()),v=lerp(c.v0,c.v1,R());if(Math.hypot(u-c.u,v-c.v)>2.2)trees.push([u,v,.75+R()*.55]);}
  const lamps:number[][]=[],along=(fn:(u:number,v:number,w:number,ax:boolean)=>void)=>{UL.forEach((l,k)=>{for(let v=-90;v<33;v+=9){const q=Math.round(v/9)*9;if(VL.some((m,j)=>Math.abs(q-m)<VW[j]+.7))continue;fn(l,q,UW[k],false);}});VL.forEach((l,k)=>{for(let u=-54;u<130;u+=9){const q=Math.round(u/9)*9;if(UL.some((m,j)=>Math.abs(q-m)<UW[j]+.7))continue;fn(q,l,VW[k],true);}});};
  along((u,v,w,ax)=>{for(const s of [-1,1]){lamps.push(ax?[u,v+s*(w+.35),0,-s]:[u+s*(w+.35),v,-s,0]);if(w>2.5)for(const o of [-3,.001,3])trees.push(ax?[u+o+1.5,v+s*(w+.8),.5+R()*.15]:[u+s*(w+.8),v+o+1.5,.5+R()*.15]);}});
  for(let u=-20;u<128;u+=6.4)if(shore(u,39)>1.6)trees.push([u,38.7+Math.sin(u*.05+.4),.62]);
  {const c=cellOf(1),p=quad(c.u0+.4,c.u1-.4,c.v0+.8,c.v1-.8);loft([p,p],[0,2.8],{style:5,c:'#c9c2b6',id:1});const [x,z]=warp(c.u,c.v);places.push({slot:1,x,z,h:8.4});}

  const glowMap=new THREE.DataTexture(new Uint8Array(64*4),64,1);U.glow.value=glowMap;glowMap.needsUpdate=true;trash.push(glowMap);
  const walls=B.geometry(),facade=facadeMaterial(U,kit),city=new THREE.Mesh(walls,facade);city.castShadow=city.receiveShadow=true;scene.add(city);

  /* Trees: a cheap crown everywhere; the detailed ones near the camera come later (detail.ts). */
  const leaf=new THREE.MeshStandardMaterial({roughness:1});leaf.onBeforeCompile=s=>{s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nvarying vec3 vL;'],['#include <begin_vertex>','#include <begin_vertex>\nvL=position;']);s.fragmentShader=splice(s.fragmentShader,['#include <common>','#include <common>\nvarying vec3 vL;'+NOISE],['#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=(.45+.55*smoothstep(.5,1.7,vL.y))*(.6+.8*vn(vL.xy*9.+vL.z*7.));']);};
  const r5=rng(5),blob=[[0,1.15,0,.62],[.42,.95,.12,.44],[-.36,.98,-.2,.46],[.05,1.55,-.08,.42],[-.1,.9,.42,.4]].map(([x,y,z,s])=>new THREE.IcosahedronGeometry(s,1).translate(x,y,z)),crown=mergeGeometries(lite?blob.slice(0,4):blob),cp=crown.attributes.position;
  for(let k=0;k<cp.count;k++){const x=cp.getX(k),y=cp.getY(k),z=cp.getZ(k),d=1+.2*(n2(x*7+z*3+20,y*7+9)-.5);cp.setXYZ(k,x*d,y,z*d);}for(let k=0;k<cp.count;k++){const x=cp.getX(k),y=cp.getY(k),z=cp.getZ(k),d=1+.34*(n2(x*11+z*5+40,y*11+3)-.5);cp.setXYZ(k,x*d,y+.12*(n2(x*13,z*13+7)-.5),z*d);}crown.computeVertexNormals();
  const onRamp=(u:number,v:number)=>{const [x,z]=warp(u,v);return outRoad.some(p=>(p.x-x)**2+(p.z-z)**2<4.4);};
  const street=(t:Tree)=>t.length<4||t[1]>-68&&t[0]<107,near=trees.filter(t=>street(t)&&!onRamp(t[0],t[1])),far=trees.filter(t=>!street(t)),low=new THREE.IcosahedronGeometry(.95,1).scale(1,1.15,1).translate(0,.95,0);
  const plant=([u,v,s,y=0]:Tree,o:THREE.Object3D)=>{const [x,z]=warp(u,v);o.position.set(x,y,z);o.rotation.y=r5()*6;o.scale.set(s,s*(.9+r5()*.3),s);},tint=(k:THREE.InstancedMesh,n:number,q=1)=>k.setColorAt(n,C().setHSL(.21+r5()*.08,.3+r5()*.16,(.12+r5()*.09)*q));
  for(const t of near)if(!t[3])t[2]*=1.75;
  const crowns=instances(stage,crown,leaf,near,(t,o,k,n)=>{plant(t,o);tint(k,n);}),held=new THREE.Matrix4(),stem=new THREE.CylinderGeometry(.05,.09,.95,6).translate(0,.45,0),bark=new THREE.MeshStandardMaterial({color:'#4a3b30',roughness:1}),stems=instances(stage,stem,bark,near,(_,o,__,n)=>{crowns.getMatrixAt(n,held);held.decompose(o.position,o.quaternion,o.scale);},{cast:false});
  const groups:Record<string,Tree[]>={};for(const t of far)(groups[Math.floor((t[0]+70)/45)+'_'+Math.floor((t[1]+210)/70)]??=[]).push(t);
  const woods=Object.values(groups).map(list=>{const k=instances(stage,low,leaf,list,(t,o,m,n)=>{plant(t,o);o.scale.y*=1+r5()*.5;tint(m,n,.55);},{cast:!lite});k.computeBoundingSphere();return k;});

  const posts=lamps.filter(([u,v])=>!onRamp(u,v));
  const headMaterial=new THREE.MeshBasicMaterial({color:'#ffd29a'}),poleMaterial=new THREE.MeshStandardMaterial({color:'#3c4148',roughness:.5,metalness:.6});
  {const pole=loose(new THREE.CylinderGeometry(.03,.045,1.9,6).translate(0,.95,0),new THREE.BoxGeometry(.75,.035,.04).translate(.34,1.88,0)),put=([u,v,dx,dz]:number[],o:THREE.Object3D)=>{const [x,z]=warp(u,v);o.position.set(x,0,z);o.rotation.y=Math.atan2(-dz,dx)+heading(u,v);};instances(stage,pole,poleMaterial,posts,put,{cast:false});instances(stage,new THREE.BoxGeometry(.32,.035,.1).translate(.62,1.855,0),headMaterial,posts,put,{cast:false});}
  const warning=new THREE.MeshBasicMaterial({color:'#ff5a4f'}),bulb=new THREE.SphereGeometry(.16,10,8);for(const p of beacons){const m=new THREE.Mesh(bulb,warning);m.position.copy(p);scene.add(m);}
  // Boats along the promenade.
  {const r=rng(31),s=new THREE.Shape();s.moveTo(-1.1,-.3);s.lineTo(-1.1,.3);s.quadraticCurveTo(.4,.42,1.3,0);s.quadraticCurveTo(.4,-.42,-1.1,-.3);const g=loose(new THREE.ExtrudeGeometry(s,{depth:.42,bevelEnabled:false}).rotateX(-Math.PI/2),new THREE.BoxGeometry(.9,.24,.4).translate(-.2,.52,0),new THREE.CylinderGeometry(.025,.025,2.7,6).translate(.2,1.6,0)),list:number[][]=[];for(let k=0;k<17;k++){const u=46+k*2.7;list.push([u,front(u)+1.7+(k%2)*.3,Math.PI/2+(r()-.5)*.1]);}instances(stage,g,new THREE.MeshStandardMaterial({color:'#eef0f0',roughness:.35}),list,([u,v,a],o)=>{const [x,z]=warp(u,v);o.position.set(x,-1.55,z);o.rotation.y=a+heading(u,v);});}

  const blocks=createHouses(stage,kit,HOUSES);

  /* The reader's own house. It is built when it is first needed, so nobody else pays for it, and hidden for a picture that leaves the page. */
  let own:House|null=null,housed=false,night=0,guest:{building:CityBuilding;tall:number;stands:Guest}|null=null;const HOME:CityBuilding={slot:OWN,address:'',name:null,level:'address',source:null,count:null};places.push(housePlace(phone));
  const showHouse=(on:boolean)=>{if(on)own??=createHouse(stage,{crown,leaf,stem,bark});if(own)own.group.visible=on;clear();};
  /** An ordinary block makes room for the house and for the guest while they can be seen. */
  const clear=()=>blocks.hide([...(own?.group.visible?[cellOf(OWN)]:[]),...(guest?.stands.group.visible?[cellOf(GUEST)]:[])]);
  const showGuest=(on:boolean)=>{if(guest){guest.stands.group.visible=on;clear();}},standing=()=>guest?[...options.buildings,guest.building]:options.buildings;
  function setHouse(on:boolean){if(on===housed)return;housed=on;showHouse(on);writeSigns();}

  /* A flag on the roof of every building that the reader follows. */
  const flags=new Map<number,THREE.Group>(),POLE=4.4,flagTime={value:0},cloth=new THREE.PlaneGeometry(3,1.7,14,1).translate(1.5,0,0),pole=new THREE.CylinderGeometry(.07,.09,POLE,8).translate(0,POLE/2,0),white=new THREE.MeshBasicMaterial({color:'#f2f5fb',fog:false,toneMapped:false}),blue=new THREE.MeshBasicMaterial({color:'#3f82ff',side:THREE.DoubleSide,fog:false,toneMapped:false});
  blue.onBeforeCompile=s=>{
    s.uniforms.uT=flagTime;s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nuniform float uT;varying float vW;'],['#include <begin_vertex>','#include <begin_vertex>\nfloat f=position.x/3.,wave=position.x*2.4-uT*5.;transformed.y+=sin(wave)*.13*f-.12*f;transformed.z+=sin(wave)*.3*f;vW=cos(wave)*f;']);
    s.fragmentShader=splice(s.fragmentShader,['#include <common>','#include <common>\nvarying float vW;'],['#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=1.+vW*.28;']);
  };
  trash.push(cloth,pole,white,blue);
  let follows=options.followed;
  function flag(followed:ReadonlySet<string>){
    follows=followed;for(const b of standing()){
      const p=places.find(item=>item.slot===b.slot),old=flags.get(b.slot);if(!p||followed.has(b.address.toLowerCase())===!!old)continue;
      if(old){scene.remove(old);flags.delete(b.slot);continue;}
      const g=new THREE.Group(),top=new THREE.Mesh(cloth,blue);g.position.set(p.x,p.h-.3,p.z);top.position.y=POLE-.9;g.add(new THREE.Mesh(pole,white),top);for(const m of g.children)m.userData={slot:b.slot};scene.add(g);flags.set(b.slot,g);
    }
    writeSigns();
  }
  /* Names on the roofs. */
  const signs:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>[]=[],signMaterials:THREE.MeshBasicMaterial[]=[];
  const marked=(slot:number)=>slot===OWN||slot===GUEST||flags.has(slot)||options.marked.includes(slot);
  function addSign(b:CityBuilding){
    const p=places.find(item=>item.slot===b.slot);if(!p)return;
    const m=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:false,fog:false,toneMapped:false}),k=new THREE.Mesh(new THREE.PlaneGeometry(),m);
    k.position.set(p.x,p.h+.35,p.z);k.renderOrder=9;k.userData={slot:b.slot,building:b,/** The point over the roof, and where that is on the screen. */roof:k.position.clone(),low:k.position.y,seen:[0,0],/** Where the name ends above when nothing pushes it aside; null behind the camera. */top:null,box:null,/** How far a marked name stands from its roof, in pixels, and how far it is drawn now. */shift:[0,0],drawn:[0,0],told:'',w:0,h:0,/** The height of the name alone. */line:b.slot===0||b.slot===2?1.7:1.9,o:1};scene.add(k);signs.push(k);signMaterials.push(m);return k;
  }
  /** Writes the signs whose words have changed, also after the language was changed. A building that has nothing to say has none. */
  function writeSigns(){
    for(const b of [...standing(),HOME]){
      const said=b===HOME&&!housed?null:options.signOf(b),k=signs.find(item=>item.userData.slot===b.slot)??(said?addSign(b):undefined);if(!k)continue;k.userData.building=b;const d=k.userData as {told:string;w:number;h:number;line:number};if(!said){d.told='';continue;}
      const {name,note}=said,told=`${name}|${note}`;if(told===d.told)continue;d.told=told;
      const c=document.createElement('canvas'),g=c.getContext('2d')!,rows=[{text:name,font:`650 96px ${FONT}`,y:68},...(note?[{text:note,font:`550 60px ${FONT}`,y:158}]:[])];
      const wide=Math.max(...rows.map(row=>{g.font=row.font;return Math.ceil(g.measureText(row.text).width);}))+40;c.width=wide;c.height=note?204:128;g.textBaseline='middle';g.textAlign='center';g.fillStyle='#fff';g.lineJoin='round';g.lineWidth=13;g.strokeStyle='rgba(16,26,46,.78)';
      for(const row of rows){g.font=row.font;g.strokeText(row.text,wide/2,row.y);g.fillText(row.text,wide/2,row.y);}
      d.w=d.line*wide/128;d.h=d.line*c.height/128;k.geometry.dispose();k.geometry=new THREE.PlaneGeometry(d.w,d.h).translate(0,d.h/2,0);
      const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;k.material.map?.dispose();k.material.map=t;k.material.needsUpdate=true;
    }
    const one=(k:THREE.Object3D)=>k.userData as {slot:number;building:CityBuilding};signs.sort((x,y)=>{const a=one(x),b=one(y);return Number(marked(b.slot))-Number(marked(a.slot))||Number(b.slot===0)-Number(a.slot===0)||(b.building.count??0)-(a.building.count??0);});
  }
  flag(options.followed);
  /** Puts the building of an address into its place, gives the place to another address, or brings the ordinary block back. */
  function setGuest(next:CityGuest|null){
    const was=guest,same=!!next&&was?.building.address.toLowerCase()===next.address.toLowerCase(),tall=next?heightOf(next.count,next.counted):0;if(!next&&!was)return;
    if(was&&(!same||was.tall!==tall)){
      was.stands.remove();places.splice(places.findIndex(p=>p.slot===GUEST),1);const cloths=flags.get(GUEST);if(cloths){scene.remove(cloths);flags.delete(GUEST);}
      const n=signs.findIndex(s=>s.userData.slot===GUEST);if(n>=0){const [sign]=signs.splice(n,1);scene.remove(sign);sign.geometry.dispose();sign.material.map?.dispose();sign.material.dispose();signMaterials.splice(signMaterials.indexOf(sign.material),1);}
      guest=null;if(!same){glow[GUEST]=bytes[GUEST*4]=0;glowMap.needsUpdate=true;if(open===GUEST)open=-1;}
    }
    if(next){const {address,name,level,source,count}=next,building:CityBuilding={slot:GUEST,address,name,level,source,count};if(guest)guest.building=building;else{const stands=createGuest(scene,{facade,bulb,warning},next);guest={building,tall,stands};places.push(stands.place);}}
    clear();flag(follows);
  }
  /** Names keep a readable size and give way to each other and to the words on the page. A name that tells what changed first looks for room beside its roof. */
  const side=V(),above=V();
  function layoutSigns(dt:number,width:number,height:number,taken:readonly number[][]){
    const boxes=[...taken],q=V(),free=(r:readonly number[])=>r[0]>14&&r[1]>4&&r[2]<width-14&&r[3]<height-4&&!boxes.some(b=>r[0]<b[2]&&r[2]>b[0]&&r[1]<b[3]&&r[3]>b[1]);
    side.setFromMatrixColumn(camera.matrixWorld,0);above.setFromMatrixColumn(camera.matrixWorld,1);
    // A flag keeps a size that can be seen, carries the name of its building and keeps other names away from its cloth.
    if(!options.calm)flagTime.value+=dt;const tops=new Map<number,number>();
    for(const [slot,f] of flags){
      const u=height/(2*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(f.position)),k=clamp(POLE*u,phone?40:52,110)/(POLE*u);f.scale.setScalar(k);f.rotation.y=Math.atan2(camera.position.x-f.position.x,camera.position.z-f.position.z);tops.set(slot,f.position.y+(POLE+.25)*k);
      q.copy(f.position).project(camera);if(q.z<1){const x=(q.x*.5+.5)*width,y=(-q.y*.5+.5)*height,h=POLE*u*k;boxes.push([x-5,y-h+1,x+3.2*u*k,y-h*.52]);}
    }
    for(const s of signs){
      if(!s.userData.told){s.userData.box=s.userData.top=null;s.userData.o=0;s.visible=false;continue;}
      s.userData.roof.y=tops.get(s.userData.slot)??s.userData.low;
      const d=s.userData as {slot:number;w:number;h:number;line:number;o:number;roof:THREE.Vector3;seen:number[];box:number[]|null;shift:number[];drawn:number[]},p=d.roof,distance=camera.position.distanceTo(p),u=height/(2*Math.tan(camera.fov*Math.PI/360)*distance),k=clamp(d.line*u,phone?19:24,40)/(d.line*u);
      s.rotation.y=Math.atan2(camera.position.x-p.x,camera.position.z-p.z);s.scale.setScalar(k);q.copy(p).project(camera);
      const x=(q.x*.5+.5)*width,y=(-q.y*.5+.5)*height,hw=d.w*u*k/2+4,tall=d.h*u*k,boxAt=([dx,dy]:readonly number[])=>[x-hw+dx,y-tall-3+dy,x+hw+dx,y+3+dy];d.seen=[x,y];s.userData.top=q.z<1?y-tall-3:null;
      let shift=[0,0],ok=q.z<1&&free(boxAt(shift));
      if(!ok&&q.z<1&&marked(d.slot)&&x>0&&x<width&&y>0&&y<height){
        const within=(dx:number)=>clamp(x+dx,hw+16,width-hw-16)-x,steps=[0,-1,-2,1,-3,2,-4,3,-5,4,-6,5],at=(list:readonly number[],sides:readonly number[])=>list.flatMap(n=>sides.map(side=>[within(side*hw),n*tall*.5])),found=[d.shift,...at(steps,[0,-.7,.7]),/* Two marked towers side by side need more room. */...at(steps,[-1,1]),...at([6,7,8],[0,-.7,.7])].find(one=>free(boxAt(one)));if(found){shift=found;ok=true;}
      }
      if(ok){d.shift=shift;boxes.push(boxAt(shift));}
      // A name that was out of sight appears in its place; one that is seen glides there.
      d.box=ok?boxAt(shift):null;const step=d.o>0?Math.min(1,dt*6):1;d.drawn=d.drawn.map((v,n)=>v+(d.shift[n]-v)*step);s.position.copy(p).addScaledVector(side,d.drawn[0]/u).addScaledVector(above,-d.drawn[1]/u);d.o=clamp(d.o+(ok?dt:-dt)*4,0,1);s.material.opacity=d.o;s.visible=d.o>0;
    }
    return boxes;
  }
  hourly.push(now=>{night=now.night;headMaterial.color.set('#ffcf96').multiplyScalar(.5+now.night*2.2);marble.emissive.set('#ffc58a');marble.emissiveIntensity=Math.max(0,now.night-.3)*.11;for(const m of coinFaces){m.emissive.set('#e08a1e');m.emissiveIntensity=Math.max(0,now.night-.3)*.28;}for(const m of signMaterials)m.color.setScalar(.95+now.night*.1);});

  /* A building lights up when a vehicle arrives. */
  /** One number for every wall, colour and tree, to the centimetre: the same number is the same city. */
  let print:number|null=null;
  const walk=()=>{let h=2166136261;const add=(list:ArrayLike<number>)=>{for(let k=0;k<list.length;k++)h=Math.imul(h^Math.round(list[k]*100),16777619);};for(const name of ['position','aInfo','color'])add(walls.attributes[name].array);for(const m of matrices)add(m.elements);return h>>>0;};
  const matrices=near.map((_,n)=>{const m=new THREE.Matrix4();crowns.getMatrixAt(n,m);return m;});
  const glow=new Float32Array(64),bytes=glowMap.image.data as Uint8Array;let open=-1;
  return {places:places as readonly Place[],props,signs,flags,flag,setHouse,showHouse,housed:()=>housed,setGuest,showGuest,/** What a tap can meet of the house and of the guest. */parts:():THREE.Object3D[]=>[...(housed&&own?own.group.children:[]),...(guest?guest.stands.group.children:[])],city,layoutSigns,writeSigns,materials:{marble,steel,headMaterial,poleMaterial,warning},print:()=>print??=walk(),trees:{matrices,colours:near.map((_,n)=>{const c=C();crowns.getColorAt(n,c);return c;}),crowns,stems},
    hit(slot:number,k:number){glow[slot]=Math.min(1.5,glow[slot]+k);},
    open(slot:number|null){open=slot??-1;if(open>=0)glow[open]=1;},
    slotOf(hit:THREE.Intersection):number|null{const slot=hit.object===city&&hit.face?walls.attributes.aInfo.getZ(hit.face.a):(hit.object.userData.slot as number|undefined)??-1;return slot>=0&&(bySlot.has(slot)||slot===OWN&&housed||slot===GUEST&&!!guest)?slot:null;},
    thin(){for(const k of woods)k.count>>=1;},
    step(dt:number,time:number,reach:number){
      coin.rotation.y+=dt*.7;warning.color.set('#ff4a3d').multiplyScalar(Math.sin(time*2.4)>.2?2.6:.3);blocks.step(dt,reach);
      let dirty=false;for(let n=0;n<64;n++){const next=Math.max(n===open?.6:0,glow[n]-dt*.7);if(next===glow[n])continue;glow[n]=next;bytes[n*4]=Math.min(next,1)*255;dirty=true;}if(dirty)glowMap.needsUpdate=true;own?.step(night,glow[OWN]);
    }};
}

/** Ordinary buildings, put together from the facade kit: detailed ones near the camera, plain ones farther away. */
function createHouses({scene,camera,U,lite}:Stage,kit:Kit,list:readonly Cell[]){
  type Lot={cell:Cell;m:THREE.Matrix4;p:THREE.Vector3;c:THREE.Color;brick:number;q:number};
  const S=.47,TINT=['#94695a','#b9ab97','#7d5a4e','#c9bfae','#a08872','#6e4f46','#b3aca0','#8f7a6c','#a39a8e','#85614f'],lots:Record<string,Lot[]>=Object.fromEntries(Object.keys(kit.houseSizes).map(k=>[k,[]])),FLOORS:[string,number][]=[['D',4],['E',5],['F',6],['G',7],['H',8],['I',10],['J',12]];let last='';
  for(const c of list){const r=rng(hash('k'+c.i+c.j)),far=Math.hypot(c.i-4.1,(c.j-1.7)*1.25),nv=c.j===5?1:2,edge=c.i<2&&c.j>2;for(let a=0;a<2;a++)for(let b=0;b<nv;b++){const u=lerp(c.u0,c.u1,(a+.5)/2),v0=lerp(c.v0,c.v1,b/nv),v1=lerp(c.v0,c.v1,(b+1)/nv),v=(v0+v1)/2,e=warp(lerp(c.u0,c.u1,a/2),v),f=warp(lerp(c.u0,c.u1,(a+1)/2),v),wide=Math.hypot(e[0]-f[0],e[1]-f[1])-.04;
    let t:string;if(nv===1)t=a?(c.i%2?'C':'B'):(c.i%2?'A':'C');else{const floors=clamp((17-far*2.5)*(.55+r()*.75)/(3*S),4,edge?4:12);t=FLOORS.map(([k,n]):[number,string]=>[Math.abs(n-floors)+(k===last&&!edge?2.2:0)+r()*.8,k]).sort((x,y)=>x[0]-y[0])[0][1];last=t;}
    const [w,d]=kit.houseSizes[t],q=Math.floor(r()*TINT.length),dp=nv===1?S:Math.min(S*1.12,(v1-v0-.12)/d),v2=nv===1?c.v1-d*dp/2-.12:b?v1-d*dp/2-.04:v0+d*dp/2+.04,[x,z]=warp(u,v2),m=new THREE.Matrix4().compose(V(x,.02,z),new THREE.Quaternion().setFromAxisAngle(V(0,1,0),heading(u,v2)+(b===0&&nv===2?Math.PI:0)),V(wide/w,S,dp));lots[t].push({cell:c,m,p:V(x,0,z),c:C(TINT[q]),brick:r()<.62?1:0,q:r()});}}
  const materials=kit.houseMaterials(U),near=lite?18:34,all:{list:Lot[];hi:THREE.InstancedMesh;lo:THREE.InstancedMesh;shadow:THREE.InstancedMesh}[]=[],info=(k:THREE.InstancedMesh)=>k.userData.b as THREE.InstancedBufferAttribute,set=(k:THREE.InstancedMesh,i:number,e:Lot)=>{k.setMatrixAt(i,e.m);k.setColorAt(i,e.c);info(k).setXY(i,e.brick,e.q);},unseen=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  for(const [t,l] of Object.entries(lots)){if(!l.length)continue;
    const make=(far:boolean,n:number)=>{const g=kit.house(t,far),k=new THREE.InstancedMesh(g,materials,n);k.userData={mirror:true,b:new THREE.InstancedBufferAttribute(new Float32Array(n*2),2)};g.setAttribute('aB',info(k));k.receiveShadow=true;k.frustumCulled=false;for(let i=0;i<n;i++)set(k,i,l[i]);scene.add(k);return k;},hi=make(false,Math.min(l.length,lite?2:4)),lo=make(true,l.length);
    const shadow=new THREE.InstancedMesh(kit.shell(t),unseen,l.length);l.forEach((e,i)=>shadow.setMatrixAt(i,e.m));shadow.castShadow=true;shadow.userData.leaf=true;scene.add(shadow);all.push({list:l,hi,lo,shadow});}
  const dir=V(),dv=V(),nothing=new THREE.Matrix4().makeScale(0,0,0);let wait=0,hidden:readonly Cell[]=[],scale=1;
  function step(dt:number,reachScale:number){if((wait-=dt)>0)return;wait=.25;scale=reachScale;camera.getWorldDirection(dir);const reach=near*reachScale;
    for(const {list,hi,lo} of all){const order=list.filter(e=>!hidden.includes(e.cell)).map((e):[number,Lot]=>{dv.copy(e.p).sub(camera.position);const a=dv.length();return [dv.dot(dir)<-9?a+200:a,e];}).sort((a,b)=>a[0]-b[0]);let i=0,j=0;for(const [a,e] of order)if(a<reach&&i<hi.instanceMatrix.count)set(hi,i++,e);else set(lo,j++,e);hi.count=i;lo.count=j;for(const k of [hi,lo]){k.instanceMatrix.needsUpdate=k.instanceColor!.needsUpdate=info(k).needsUpdate=true;}}}
  return {step,/** Leaves out the buildings of these blocks and brings all others back. Which ones are drawn in detail is chosen anew for the camera as it stands. */hide(cells:readonly Cell[]){if(cells.length!==hidden.length||cells.some(c=>!hidden.includes(c))){hidden=cells;for(const {list,shadow} of all){list.forEach((e,n)=>shadow.setMatrixAt(n,hidden.includes(e.cell)?nothing:e.m));shadow.instanceMatrix.needsUpdate=true;}}wait=0;step(0,scale);}};
}
