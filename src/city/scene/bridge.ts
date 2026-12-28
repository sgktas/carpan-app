import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {CityEvent} from '../contract';
import {instances,type City} from './buildings';
import type {Stage} from './look';
import {V,beside,cellOf,clamp,heading,lerp,OUT_JOIN,outRoad,railAt,railLength,railTurn,warp} from './plan';

const T1=62,T2=150,A0=22,A3=190,TOP=27;

/** The suspension bridge with its railway, the narrow road beside it, the station, and the train that brings money in. */
export function createBridge(stage:Stage,city:City,arrive:(event:CityEvent)=>void){
  const {scene,hourly}=stage,{steel,marble,headMaterial,warning}=city.materials,metal=new THREE.MeshStandardMaterial({color:'#b9bfc6',roughness:.5,metalness:.35});
  const solid=(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,o:{slot?:number;ry?:number}={})=>{const k=new THREE.Mesh(g,m);k.position.set(x,y,z);k.castShadow=k.receiveShadow=true;if(o.slot!==undefined){k.userData.slot=o.slot;city.props.push(k);}if(o.ry)k.rotation.y=o.ry;scene.add(k);return k;};
  const along=(s:number,o:THREE.Object3D)=>{const p=railAt(s);o.position.copy(p);o.lookAt(p.add(railTurn(s)));};

  const box=(w:number,h:number,d:number,x:number,y:number)=>new THREE.BoxGeometry(w,h,d).translate(x,y,0),deck=[...Array(Math.floor(railLength/2))].map((_,k)=>k*2+1);
  instances(stage,mergeGeometries([box(2.3,.32,2.06,0,-.3),box(.09,.09,2.06,.36,-.09),box(.09,.09,2.06,-.36,-.09),box(.07,.4,2.06,1.1,.02),box(.07,.4,2.06,-1.1,.02),box(1.4,.4,2.06,0,-.62)]),metal,deck,along).userData.mirror=true;
  const cable=(s:number)=>{const y=railAt(s).y;if(s<T1){const t=(s-A0)/(T1-A0);return lerp(y+.2,TOP,t*t*.55+t*.45);}if(s>T2){const t=(A3-s)/(A3-T2);return lerp(y+.2,TOP,t*t*.55+t*.45);}const t=(s-T1)/(T2-T1)*2-1;return lerp(y+1.6,TOP,t*t);},hangers:number[][]=[];
  for(const o of [-1.18,1.18]){
    const points:THREE.Vector3[]=[];for(let s=A0;s<=A3;s+=2){const p=railAt(s).add(beside(s,o)),y=cable(s),low=p.y;p.y=y;points.push(p);if(s%4===0&&Math.abs(s-T1)>2&&Math.abs(s-T2)>2)hangers.push([p.x,low,p.z,y-low]);}
    const curve=new THREE.CatmullRomCurve3(points);solid(new THREE.TubeGeometry(curve,150,.11,6),metal,0,0,0);instances(stage,new THREE.SphereGeometry(.11,6,5),headMaterial,[...Array(46)].map((_,k)=>curve.getPointAt(k/45)),(p,q)=>{q.position.copy(p).y+=.16;},{cast:false});
  }
  instances(stage,new THREE.CylinderGeometry(.03,.03,1,4).translate(0,.5,0),metal,hangers,([x,y,z,h],o)=>{o.position.set(x,y,z);o.scale.y=h;},{cast:false});
  for(const s of [T1,T2]){
    const p=railAt(s),d=railTurn(s),legs:THREE.BufferGeometry[]=[];for(const o of [-1.35,1.35])legs.push(new THREE.BoxGeometry(.75,TOP+4.6,1).translate(o,(TOP+4.6)/2-3.2,0));for(const y of [2,p.y+5.2,p.y+11,TOP-.4])legs.push(new THREE.BoxGeometry(3,.75,.7).translate(0,y,0));legs.push(new THREE.BoxGeometry(5,2.6,3.6).translate(0,-2,0));
    solid(mergeGeometries(legs),metal,p.x,0,p.z,{ry:Math.atan2(d.x,d.z)});const m=new THREE.Mesh(new THREE.SphereGeometry(.2,10,8),warning);m.position.set(p.x,TOP+1.7,p.z);scene.add(m);
  }
  const pillar=(p:THREE.Vector3,a:number,b:number)=>solid(new THREE.CylinderGeometry(a,b,p.y+2.6,14),metal,p.x,(p.y-3.4)/2-.1,p.z);
  for(const s of [8,15])pillar(railAt(s),.5,.65);for(let s=A3+12;s<railLength;s+=16)pillar(railAt(s),.55,.7);

  /* The road for money that leaves: a slab with two low rails, carried by the bridge. */
  const from=outRoad.findIndex(p=>p.y>.05),line=outRoad.slice(from),sides=line.map((_,k)=>{const d=line[Math.min(k+1,line.length-1)].clone().sub(line[Math.max(k-1,0)]);return V(-d.z,0,d.x).normalize();});
  const sweep=(a:number,b:number,low:number,high:number)=>{
    const p:number[]=[],ix:number[]=[];line.forEach((q,k)=>{const at=(o:number,y:number)=>{const r=q.clone().addScaledVector(sides[k],o);return [r.x,r.y+y,r.z];},c=[at(a,high),at(b,high),at(b,low),at(a,low)];for(let e=0;e<4;e++)p.push(...c[e],...c[(e+1)%4]);
      if(k)for(let e=0;e<4;e++){const i=k*8+e*2,j=i-8;ix.push(j,i,j+1,j+1,i,i+1);}});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();return g;
  };
  const both=(m:THREE.MeshStandardMaterial)=>{m.side=THREE.DoubleSide;return m;};
  solid(sweep(-1.05,1.05,-.32,0),both(new THREE.MeshStandardMaterial({color:'#4b4f55',roughness:.9})),0,0,0);solid(mergeGeometries([sweep(-1.08,-1,0,.26),sweep(1,1.08,0,.26)]),both(metal.clone()),0,0,0);
  const arms:number[]=[];for(let s=OUT_JOIN;s<railLength-2;s+=6)arms.push(s);instances(stage,new THREE.BoxGeometry(3.2,.22,.3).translate(-2.4,-.56,0),metal,arms,along);
  for(let k=4;k<30;k+=7)if(line[k].y>.7)pillar(line[k].clone().add(V(0,-.3,0)),.3,.4);

  /* The station. */
  const c=cellOf(1),L=c.u1-c.u0+1.4,radius=2.7,[x,z]=warp(c.u,-21),ry=heading(c.u,c.v),ribs:THREE.BufferGeometry[]=[];for(let k=0;k<=9;k++)ribs.push(new THREE.TorusGeometry(radius,.09,6,28,Math.PI).rotateY(Math.PI/2).translate(-L/2+k*L/9,0,0));for(let k=1;k<8;k++){const a=k/8*Math.PI;ribs.push(new THREE.CylinderGeometry(.05,.05,L,5).rotateZ(Math.PI/2).translate(0,Math.sin(a)*radius,Math.cos(a)*radius));}
  solid(mergeGeometries(ribs),steel,x,2.9,z,{ry});
  const roof=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,L,40,1,true,0,Math.PI).rotateZ(Math.PI/2),new THREE.MeshStandardMaterial({color:'#9fc0d6',roughness:.06,metalness:.7,transparent:true,opacity:.42,side:THREE.DoubleSide,emissive:'#ffb067',emissiveIntensity:.18}));roof.rotation.y=ry;roof.position.set(x,2.9,z);roof.userData.slot=1;scene.add(roof);city.props.push(roof);
  solid(new THREE.BoxGeometry(L,.3,radius*2+.4),marble,x,2.71,z,{ry,slot:1});

  /* The train. */
  const wagons:THREE.Group[]=[],shell=new RoundedBoxGeometry(1.05,1.1,4.1,4,.26).translate(0,.62,0),windows=new THREE.BoxGeometry(1.07,.36,3.6).translate(0,.8,0),stripe=new THREE.BoxGeometry(1.065,.1,4).translate(0,.4,0);
  const body=new THREE.MeshStandardMaterial({color:'#eef0f2',roughness:.28,metalness:.35}),glass=new THREE.MeshStandardMaterial({color:'#0f1622',roughness:.1,metalness:.6,emissive:'#ffcf92',emissiveIntensity:1}),blue=new THREE.MeshBasicMaterial({color:'#1f5fc4'});
  for(let k=0;k<7;k++){const q=new THREE.Group(),m=new THREE.Mesh(shell,body);m.castShadow=true;q.add(m,new THREE.Mesh(windows,glass),new THREE.Mesh(stripe,blue));q.visible=false;scene.add(q);wagons.push(q);}
  hourly.push(now=>{glass.emissiveIntensity=.15+now.night*.9;});
  const queue:CityEvent[]=[];let train:{t:number;event:CityEvent;arrived:boolean}|null=null;
  return {wagons,/** Three trains may wait; the smallest arrivals beyond that have no train of their own. */call(event:CityEvent){queue.push(event);if(queue.length>3)queue.splice(queue.reduce((low,item,k)=>item.units<queue[low].units?k:low,0),1);},clear(){queue.length=0;train=null;for(const w of wagons)w.visible=false;},waiting:()=>queue.length+(train?1:0),
    step(dt:number){
      if(!train&&queue.length)train={t:0,event:queue.shift()!,arrived:false};if(!train)return;
      const run=250,total=13;train.t+=dt;let s=2;
      if(train.t<total)s=2+run*Math.pow(1-train.t/total,1.9);else if(train.t<total+3){if(!train.arrived){train.arrived=true;arrive(train.event);}}
      else{const k=(train.t-total-3)/10;s=2+run*k*k;if(k>1){train=null;for(const w of wagons)w.visible=false;return;}}
      wagons.forEach((w,k)=>{const q=clamp(s+2+k*4.25,0,railLength),p=railAt(q),d=railTurn(q);w.visible=true;w.position.copy(p).y-=.12;w.lookAt(p.x+d.x,p.y-.12+d.y,p.z+d.z);});
    }};
}
