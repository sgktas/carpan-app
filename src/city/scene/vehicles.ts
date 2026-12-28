import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {MODELS,type Kit} from './assets';
import {instances,loose,type City} from './buildings';
import {C,type Stage} from './look';
import {CAP,UL,UW,V,VL,VW,carScale,clamp,hash,heading,warp,type Car,type Traffic,type VehicleKind} from './plan';

const PAINT:Record<VehicleKind,string[]>={car:['#e9ebed','#16181b','#8f959b','#b7bcc1','#56636f','#1e3f73','#2d4a3e','#d8d2c4','#3b4047','#c9a227'],van:['#f1f2f3','#e6e8ea','#28508f','#d9dcdf'],truck:['#2f6f62','#1f4e9b','#f1f2f3','#d98a1f']},FAILED='#c22a24';
export const modelOf=(car:Car)=>car.kind==='truck'?null:MODELS[car.kind][hash(car.event.hash+'m')%MODELS[car.kind].length];

/* The truck is drawn here; cars and vans are ready-made models. */
const paint=(g:THREE.BufferGeometry,c:string)=>{const n=g.index?g.toNonIndexed():g.clone(),k=C(c),a=new Float32Array(n.attributes.position.count*3);for(let i=0;i<a.length;i+=3)a.set([k.r,k.g,k.b],i);n.setAttribute('color',new THREE.BufferAttribute(a,3));for(const q of Object.keys(n.attributes))if(!['position','normal','color'].includes(q))n.deleteAttribute(q);return n;};
const block=(w:number,h:number,d:number,x:number,y:number,z:number,c:string)=>paint(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
const wheel=(x:number,z:number,r:number)=>[paint(new THREE.CylinderGeometry(r,r,.12,18).rotateZ(Math.PI/2).translate(x,r,z),'#0d0e10'),paint(new THREE.CylinderGeometry(r*.6,r*.6,.125,12).rotateZ(Math.PI/2).translate(x,r,z),'#8d9297')];
export function truckGeometry(lite:boolean){
  const side=(points:number[][],w:number,c:string,b:number)=>{const s=new THREE.Shape();points.forEach((p,k)=>{if(!k)s.moveTo(p[0],p[1]);else if(p.length>2)s.quadraticCurveTo(p[0],p[1],p[2],p[3]);else s.lineTo(p[0],p[1]);});return paint(new THREE.ExtrudeGeometry(s,{depth:w-2*b,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:lite?1:3,curveSegments:6}).translate(0,0,-(w/2-b)).rotateY(-Math.PI/2),c);};
  return mergeGeometries([side([[.86,.2],[.86,1],[.9,1.08,1,1.08],[1.38,1.05],[1.52,.62],[1.55,.2]],.8,'#fff',.05),side([[1.36,.98],[1.44,.98],[1.57,.64],[1.4,.64]],.7,'#0c1118',.02),block(.815,.26,.26,0,.8,1.22,'#0c1118'),block(.5,.12,2.9,0,.3,-.2,'#1b1e23'),
    side([[-1.72,.4],[-1.72,1.3],[.76,1.3],[.76,.4]],.84,'#e9edf1',.02),block(.85,.34,1.9,0,.86,-.5,'#1f5fc4'),...[1.2,-.95,-1.38].flatMap(z=>[...wheel(.33,z,.19),...wheel(-.33,z,.19)])]);
}
const gradient=(w:number,h:number,circle:[number,number,number,number,number,number],stops:[number,string][])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d')!,q=g.createRadialGradient(...circle);for(const [at,colour] of stops)q.addColorStop(at,colour);g.fillStyle=q;g.fillRect(0,0,w,h);return new THREE.CanvasTexture(c);};

/** Draws what the traffic plan moves. */
export function createVehicles(stage:Stage,kit:Kit,traffic:Traffic,city:City){
  const {scene,camera,lite,phone,U,hourly,now}=stage,scale=carScale(phone),o=new THREE.Object3D();o.rotation.order='YXZ';
  const add=<T extends THREE.Object3D>(m:T)=>{m.frustumCulled=false;scene.add(m);return m;},many=(g:THREE.BufferGeometry,m:THREE.Material,n:number)=>{const k=add(new THREE.InstancedMesh(g,m,n));k.count=0;return k;};
  const material=kit.vehicleMaterial(U),lampMaterial=new THREE.MeshBasicMaterial({vertexColors:true}),truck=many(truckGeometry(lite),new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.32,metalness:.25,clearcoat:1,clearcoatRoughness:.08}),CAP.truck),lamps=many(mergeGeometries([block(.14,.09,.03,.27,.36,1.61,'#fff'),block(.14,.09,.03,-.27,.36,1.61,'#fff'),block(.14,.08,.03,.3,.36,-1.75,'#f11'),block(.14,.08,.03,-.3,.36,-1.75,'#f11')]),lampMaterial,CAP.truck);
  truck.setColorAt(0,C());truck.castShadow=truck.receiveShadow=true;
  type Fleet={m:THREE.InstancedMesh;on:THREE.InstancedBufferAttribute;cap:number;n:number};
  const fleets:Record<string,[Fleet,Fleet]>={};for(const kind of ['car','van'] as const)for(const name of MODELS[kind])fleets[name]=([['hi',lite?10:40],['lo',kind==='van'?120:160]] as const).map(([level,cap])=>{const m=many(kit.vehicle(name,level),material,cap),on=new THREE.InstancedBufferAttribute(new Float32Array(cap),1);m.geometry.setAttribute('aOn',on);m.setColorAt(0,C());m.castShadow=m.receiveShadow=true;return {m,on,cap,n:0};}) as [Fleet,Fleet];
  /* Light on the road, a glare at the lamps, a soft shadow under each vehicle and smoke. */
  const beamMaterial=new THREE.MeshBasicMaterial({map:gradient(64,128,[32,96,0,32,80,60],[[0,'rgba(255,255,255,1)'],[.4,'rgba(255,255,255,.35)'],[1,'rgba(255,255,255,0)']]),color:'#ffe6bd',transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),beam=many(new THREE.PlaneGeometry(1.5,3.6).rotateX(-Math.PI/2).rotateY(Math.PI).translate(0,.04,2.3),beamMaterial,260);beam.renderOrder=3;
  const GLARES=900,places=new Float32Array(GLARES*3),shades=new Float32Array(GLARES*3),glareMaterial=new THREE.PointsMaterial({size:phone?4.5:4.6,vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,map:gradient(64,64,[32,32,0,32,32,32],[[0,'#fff'],[.18,'rgba(255,255,255,.75)'],[.45,'rgba(255,255,255,.14)'],[1,'rgba(255,255,255,0)']])});
  glareMaterial.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <logdepthbuf_vertex>',`gl_PointSize=min(gl_PointSize,${phone?'70.':'64.'});\n#include <logdepthbuf_vertex>`);};
  const glare=add(new THREE.Points(new THREE.BufferGeometry(),glareMaterial));glare.geometry.setAttribute('position',new THREE.BufferAttribute(places,3));glare.geometry.setAttribute('color',new THREE.BufferAttribute(shades,3));glare.renderOrder=4;
  const puffs:{p:THREE.Vector3;t:number;x:number}[]=[],smoke=many(new THREE.IcosahedronGeometry(.22,2),new THREE.MeshStandardMaterial({color:'#8a8a8c',transparent:true,opacity:.32,roughness:1,depthWrite:false}),110);
  const soft=document.createElement('canvas');soft.width=64;soft.height=128;{const g=soft.getContext('2d')!;g.filter='blur(9px)';g.fillStyle='#000';g.fillRect(14,16,36,96);}
  const shadow=many(new THREE.PlaneGeometry(1,2).rotateX(-Math.PI/2).translate(0,.022,0),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(soft),transparent:true,opacity:.62,depthWrite:false,fog:false}),420);shadow.renderOrder=2;shadow.userData.leaf=true;
  const ring=new THREE.Mesh(new THREE.RingGeometry(1.05,1.16,56).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:C('#ffffff').multiplyScalar(1.4),transparent:true,opacity:.9}));ring.visible=false;scene.add(ring);

  /* Traffic lights. */
  type Post=[number,number,0|1,number,number,number,number];const posts:Post[]=[];
  UL.forEach((u,i)=>VL.forEach((v,j)=>{for(const [along,dx,dz] of [[1,1,0],[1,-1,0],[0,0,1],[0,0,-1]] as const){if(i===0&&dx===1&&along||j===VL.length-1&&dz===-1&&!along)continue;const [a,b]=along?[u-dx*(UW[i]+1.35),v+dx*(VW[j]+.3)]:[u-dz*(UW[i]+.3),v-dz*(VW[j]+1.35)];posts.push([a,b,along,i,j,dx,dz]);}}));
  instances(stage,loose(new THREE.CylinderGeometry(.03,.035,1.25,6).translate(0,.62,0),new THREE.BoxGeometry(.13,.34,.1).translate(0,1.25,0)),city.materials.poleMaterial,posts,([u,v,,,,dx,dz],q)=>{const [x,z]=warp(u,v);q.position.set(x,0,z);q.rotation.y=Math.atan2(-dx,-dz)+heading(u,v);},{cast:false});
  const RED=C('#ff2a1c').multiplyScalar(1.7),GREEN=C('#20ff8a').multiplyScalar(1.3),bulbs=instances(stage,new THREE.SphereGeometry(.062,8,6),new THREE.MeshBasicMaterial(),posts,([u,v],q,k,n)=>{const [x,z]=warp(u,v);q.position.set(x,1.25,z);k.setColorAt(n,RED);},{cast:false});let signals=0;
  hourly.push(t=>{beamMaterial.opacity=clamp(t.night*.3,0,.45);lampMaterial.color.setScalar(.7+t.night*2);});

  function draw(dt:number,level:number,near:number,followed:Car|null){
    let beams=0,glares=0,shadows=0,trucks=0;for(const k in fleets)fleets[k][0].n=fleets[k][1].n=0;const reach=lite?16:level>1?20:42,night=clamp(now.night-.15,0,1);beamMaterial.opacity=clamp(now.night*.3,0,.45)*(1-.8*near);
    for(const car of traffic.vehicles()){
      const halt=car.state==='stopped'||car.wait>0;if(halt&&Math.random()<dt*8&&puffs.length<108)puffs.push({p:V(car.x+Math.sin(car.angle)*.5,car.y+.4,car.z+Math.cos(car.angle)*.5),t:0,x:(Math.random()-.5)*.4});
      const {points,len}=car.route,a=points[car.k-1],b=points[car.k],pitch=b[2]===a[2]?0:Math.atan2(b[2]-a[2],len[car.k]-len[car.k-1]),grow=Math.max(Math.min(1,car.age*2)*(1-car.gone),.001),colour=car.ok?PAINT[car.kind][car.seed%PAINT[car.kind].length]:FAILED,model=modelOf(car);
      o.position.set(car.x,car.y,car.z);o.rotation.set(-pitch,car.angle,0);o.scale.setScalar(grow*scale);o.updateMatrix();const off=halt&&Math.sin(U.time.value*8)<0||car.park>1.5,dx=camera.position.x-car.x,dy=camera.position.y-car.y,dz=camera.position.z-car.z,flat=Math.hypot(dx,dz)||1;
      if(model){const [hi,lo]=fleets[model],f=Math.hypot(flat,dy)<reach&&hi.n<hi.cap?hi:lo;if(f.n<f.cap){const i=f.n++;f.m.setMatrixAt(i,o.matrix);f.m.setColorAt(i,tint(colour));f.on.array[i]=off?0:car.brake?2:1;}}
      else{truck.setMatrixAt(trucks,o.matrix);truck.setColorAt(trucks,tint(colour));}
      if(!halt&&!car.park&&beams<260)beam.setMatrixAt(beams++,o.matrix);
      if(shadows<420){const w=car.kind==='truck'?1.75:car.kind==='van'?1.25:1.08;o.scale.set(w*grow*scale*1.05,1,(car.kind==='truck'?2.35:car.kind==='van'?1.3:1.06)*grow*scale);o.updateMatrix();shadow.setMatrixAt(shadows++,o.matrix);}
      if(!model){o.scale.setScalar(off?.001:grow*scale);o.updateMatrix();lamps.setMatrixAt(trucks++,o.matrix);}
      if(!off&&car.park<1.5&&night>0){
        const fx=Math.sin(car.angle),fz=Math.cos(car.angle),f=(dx*fx+dz*fz)/flat,e=f>0?1:-1,w=clamp((flat-7)/48,.035,1)*Math.min(1,Math.abs(f)*1.6)*night*grow*(e<0&&car.brake?1.5:1),info=model?kit.lamps[model]:null,lamp=info?(e>0?info.front:info.tail):null,two=lamp&&flat<70?1:0;
        for(let side=-two;side<=two&&glares<GLARES-1;side+=2){const ahead=lamp?Math.abs(lamp[2])*scale+.07:traffic.length(car.kind)+.45,high=lamp?lamp[1]*scale:.55,wide=lamp?lamp[0]*scale*side:0,s=two?w*.3:w*.8;places.set([car.x+fx*ahead*e+fz*wide,car.y+high,car.z+fz*ahead*e-fx*wide],glares*3);shades.set(e>0?[3.4*s,2.8*s,1.9*s]:[1.7*s,.1*s,.05*s],glares*3);glares++;if(!two)break;}
      }
    }
    for(const k in fleets)for(const f of fleets[k]){f.m.count=f.n;f.m.instanceMatrix.needsUpdate=f.m.instanceColor!.needsUpdate=f.on.needsUpdate=true;}
    for(const [m,n] of [[truck,trucks],[lamps,trucks],[beam,beams],[shadow,shadows]] as const){m.count=n;m.instanceMatrix.needsUpdate=true;}truck.instanceColor!.needsUpdate=true;
    glare.geometry.setDrawRange(0,glares);glare.geometry.attributes.position.needsUpdate=glare.geometry.attributes.color.needsUpdate=true;
    let n=0;o.rotation.set(0,0,0);for(let k=puffs.length-1;k>=0;k--){const p=puffs[k];p.t+=dt;if(p.t>2.6){puffs.splice(k,1);continue;}o.position.set(p.p.x+p.x*p.t+p.t*.25,p.p.y+p.t*.95,p.p.z);o.scale.setScalar((.5+p.t*1.1)*(1-p.t/2.7));o.updateMatrix();smoke.setMatrixAt(n++,o.matrix);}smoke.count=n;smoke.instanceMatrix.needsUpdate=true;
    ring.visible=!!followed;if(followed){ring.position.set(followed.x,followed.y+.06,followed.z);ring.scale.setScalar(followed.kind==='truck'?1.9:1.1);}
    if(U.time.value>=signals){signals=U.time.value+.25;posts.forEach((p,k)=>bulbs.setColorAt(k,traffic.red(p[2],p[3],p[4])?RED:GREEN));bulbs.instanceColor!.needsUpdate=true;}
  }
  const tints:Record<string,THREE.Color>={},tint=(c:string)=>tints[c]??=C(c);
  return {draw};
}
