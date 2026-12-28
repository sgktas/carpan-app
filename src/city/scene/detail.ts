import * as THREE from 'three';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import leavesUrl from '../assets/leaves.webp?url';
import barkUrl from '../assets/bark.webp?url';
import {splice,texture,type Kit,type Uniforms} from './assets';
import type {City} from './buildings';
import {C,type Stage} from './look';
import {V} from './plan';

/* What a first look does not need: real leaves near the camera and soft shadow in the corners. */
function treeMaterial(U:Uniforms,leaves:THREE.Texture,bark:THREE.Texture){
  const m=new THREE.MeshStandardMaterial({map:leaves,roughness:.85,side:THREE.DoubleSide});m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uBark:{value:bark},uSun:U.sun,uTime:U.time});
    s.vertexShader=splice(s.vertexShader,['#include <common>','#include <common>\nattribute vec3 aC;varying vec3 vC;uniform float uTime;'],['#include <begin_vertex>','#include <begin_vertex>\nvC=aC;{float w=uTime*1.3+aC.z*9.+instanceMatrix[3].x;transformed+=vec3(sin(w),sin(w*1.3)*.5,cos(w*.9))*.0035*aC.y;}']);
    s.fragmentShader=splice(s.fragmentShader,['#include <common>','#include <common>\nvarying vec3 vC;uniform sampler2D uBark;uniform vec3 uSun;vec3 vE;'],
    ['#include <map_fragment>','vE=vec3(0.);if(vC.y>.5){vec4 t=texture2D(map,vMapUv);if(t.a<.3)discard;float l=dot(t.rgb,vec3(.3,.6,.1));vec3 c=mix(vec3(l),t.rgb,.72)*mix(vec3(.3,.39,.22),vec3(.5,.54,.29),vC.z)*vColor.rgb;diffuseColor.rgb=c*(.35+.65*vC.x);vE=c*vec3(1.1,1.,.45)*uSun*vC.x*vC.x*.05;}else diffuseColor.rgb=texture2D(uBark,vMapUv).rgb*.8*vC.x;'],
    ['#include <color_fragment>',''],['#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'],
    ['#include <aomap_fragment>','reflectedLight.indirectDiffuse*=.25+.75*vC.x;reflectedLight.indirectSpecular*=vC.x*.5;'],['#include <emissivemap_fragment>','totalEmissiveRadiance+=vE;']);};return m;
}
export async function createTrees({scene,camera,U,lite}:Stage,kit:Kit,{trees}:City){
  const [leaves,bark]=await Promise.all([texture(leavesUrl,true),texture(barkUrl,true)]),{matrices,colours,crowns,stems}=trees,material=treeMaterial(U,leaves,bark),depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:leaves,alphaTest:.3,side:THREE.DoubleSide});
  const N1=lite?8:18,N2=lite?70:180,group=new THREE.Group(),make=(g:THREE.BufferGeometry,m:THREE.Material,n:number,cast:boolean)=>{const k=new THREE.InstancedMesh(g,m,n);k.customDepthMaterial=depth;k.castShadow=cast;k.receiveShadow=true;k.frustumCulled=false;k.count=0;k.setColorAt(0,C());k.userData.leaf=true;group.add(k);return k;};
  const hi=make(kit.vehicle('tree','hi'),material,N1,false),lo=make(kit.vehicle('tree','lo'),material,N2,true),shade=make(lo.geometry,new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}),N1,true);
  const places=matrices.map(m=>V().setFromMatrixPosition(m)),big=new THREE.Matrix4().makeScale(2.05,2.05,2.05),held=new THREE.Matrix4(),dir=V(),dv=V(),tones=matrices.map((_,n)=>C().setHSL(.2+.05*((n*37)%11)/11,.25,.72+.2*((n*53)%17)/17));let wait=0;
  return {group,textures:[leaves,bark],show(){scene.add(group);wait=0;},
    step(dt:number,level:number){
      if((wait-=dt)>0)return;wait=.3;camera.getWorldDirection(dir);const order=places.map((p,n):[number,number]=>{dv.copy(p).sub(camera.position);const l=dv.length();return [l+(dv.dot(dir)<-3?90:0),n];}).sort((a,b)=>a[0]-b[0]),share=level>1?.4:1,a=Math.round(N1*share),cap=Math.round(N2*share);let i=0,j=0,k=0;
      order.forEach(([l,n],q)=>{if(q<a&&l<32){held.multiplyMatrices(matrices[n],big);hi.setMatrixAt(i,held);shade.setMatrixAt(i,held);hi.setColorAt(i++,tones[n]);}else if(j<cap&&l<120){held.multiplyMatrices(matrices[n],big);lo.setMatrixAt(j,held);lo.setColorAt(j++,tones[n]);}else{crowns.setMatrixAt(k,matrices[n]);stems.setMatrixAt(k,matrices[n]);crowns.setColorAt(k++,colours[n]);}});
      hi.count=shade.count=i;lo.count=j;crowns.count=stems.count=k;for(const m of [hi,lo,shade,crowns,stems]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
    }};
}
export function createShade({scene,camera}:Stage){
  const pass=new GTAOPass(scene,camera,4,4);pass.updateGtaoMaterial({radius:2.2,distanceExponent:1.5,thickness:2,scale:1.15,samples:12,distanceFallOff:1,screenSpaceRadius:false});pass.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:5,rings:2,samples:12});
  const size=pass.setSize.bind(pass);pass.setSize=(w,h)=>size(Math.round(w*.55),Math.round(h*.55));
  // Leaves and soft shadows have holes that this pass cannot see, so it leaves them out.
  const own=pass as unknown as {_overrideVisibility():void;_visibilityCache:THREE.Object3D[]},hide=own._overrideVisibility;own._overrideVisibility=function(){hide.call(this);scene.traverse(o=>{if(o.userData.leaf&&o.visible){o.visible=false;this._visibilityCache.push(o);}});};
  return pass;
}
