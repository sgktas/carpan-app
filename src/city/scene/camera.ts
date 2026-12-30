import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {Vector3} from 'three';
import {HOUSE} from '../contract';
import type {Place} from './buildings';
import type {Stage} from './look';
import {V,cellOf,clamp,heading,lerp,warp,type Car} from './plan';

type View=[Vector3,number,number,number];
/** Where the camera stands: turning by hand, flying to a building or riding behind a vehicle. */
export function createCamera({camera,canvas,phone,calm,U}:Stage){
  const HOME:View=[phone?V(4,9,8):V(0,10.2,5),phone?.02:.38,phone?.27:.225,phone?150:110],controls=new OrbitControls(camera,canvas);
  Object.assign(controls,{enableDamping:true,dampingFactor:.06,minDistance:9,maxDistance:230,minPolarAngle:.3,maxPolarAngle:1.52,screenSpacePanning:false,zoomToCursor:true});
  let near=0,fly:{t:number;seconds:number;from:View;to:View}|null=null,chase:Car|null=null,drift=!calm,lowered=false,usual=true,/** The usual view while a building is greeted. */greeting:View|null=null,/** Whose view that is. */greeted:number|null=null;const usualView=()=>greeting??HOME;
  const place=(t:Vector3,az:number,el:number,d:number)=>{controls.target.copy(t);camera.position.set(t.x+Math.sin(az)*Math.cos(el)*d,t.y+Math.sin(el)*d,t.z+Math.cos(az)*Math.cos(el)*d);camera.lookAt(t);};
  function flyTo(t:Vector3,d:number,el:number,az:number|null,seconds=1.8){const o=camera.position.clone().sub(controls.target),a0=Math.atan2(o.x,o.z),a1=az??a0;chase=null;fly={t:0,seconds:calm?.01:seconds,from:[controls.target.clone(),a0,Math.asin(clamp(o.y/o.length(),-1,1)),o.length()],to:[t,a0+Math.atan2(Math.sin(a1-a0),Math.cos(a1-a0)),el,d]};}
  controls.addEventListener('start',()=>{drift=usual=false;fly=null;chase=null;});place(...HOME);controls.update();
  return {place,
    /** Remembers where the camera stands; the answer brings it back. */
    keep(){const p=camera.position.clone(),q=camera.quaternion.clone(),t=controls.target.clone();return()=>{camera.position.copy(p);camera.quaternion.copy(q);controls.target.copy(t);};},
    /** The first seconds: a slow approach to the usual view, unless a building was opened before. */
    approach(){if(calm||!usual)return;const [t,az,el,d]=usualView();place(t.clone().add(V(-8,-1,0)),az-.42,el*.5,d*.82);flyTo(t,d,el,az,4.2);},
    home(seconds=1.8){drift=!calm;usual=true;const [t,az,el,d]=usualView();flyTo(t,d,el,az,seconds);},
    greet(p:Place|null){
      if(!phone||greeted===(p?.slot??null))return;greeted=p?.slot??null;if(p){const {u,v}=cellOf(p.slot),[x,z]=warp(u,v+25);const low=innerHeight<620;greeting=[V(x,(low?-2:1)+Math.max(0,p.h-12)*(low?.75:.6),z),heading(u,v)-.12,.3,low?118:112];}else greeting=null;
      if(usual)this.home();
    },
    /** On a phone the words cover the coast road, so the view moves down when the reader has a house there. */
    lower(on:boolean){if(!phone||lowered===on)return;lowered=on;HOME[0].y+=on?-5.5:5.5;if(usual&&!fly&&!greeting)flyTo(HOME[0],HOME[3],HOME[2],HOME[1]);},
    /** `tall` words cover more of a phone, so the house stands higher there. */
    visit(p:Place,tall=false){drift=usual=false;if(p.slot===HOUSE)return phone&&tall?flyTo(V(p.x+3,.5,p.z+9.5),41,.27,.3): flyTo(V(p.x,2.8,p.z),phone?46:25,.27,.3);flyTo(V(p.x,p.h*.52,p.z),phone?Math.max(60,p.h*2.6+24):Math.max(34,p.h*1.75+20),p.slot===2?.2:.36,null);},
    follow(car:Car){fly=null;drift=usual=false;chase=car;},release(){chase=null;},chasing:()=>chase,near:()=>near,hold(view:View){fly=null;chase=null;drift=usual=false;place(...view);controls.update();},
    step(dt:number){
      if(chase){const c=chase,s=c.kind==='truck'?1.5:1,back=V(c.x-Math.sin(c.angle)*7.5*s-Math.cos(c.angle)*1.6,c.y+3.1*s,c.z-Math.cos(c.angle)*7.5*s+Math.sin(c.angle)*1.6);camera.position.lerp(back,1-Math.exp(-dt*2.3));controls.target.lerp(V(c.x+Math.sin(c.angle)*3,c.y+.9,c.z+Math.cos(c.angle)*3),1-Math.exp(-dt*4));camera.lookAt(controls.target);}
      else if(fly){fly.t=Math.min(1,fly.t+dt/fly.seconds);const e=fly.t<.5?4*fly.t**3:1-Math.pow(-2*fly.t+2,3)/2,[t0,a0,e0,d0]=fly.from,[t1,a1,e1,d1]=fly.to;place(t0.clone().lerp(t1,e),lerp(a0,a1,e),lerp(e0,e1,e),lerp(d0,d1,e));if(fly.t===1)fly=null;}
      else{if(drift){const o=camera.position.clone().sub(controls.target);o.applyAxisAngle(V(0,1,0),Math.cos(U.time.value*.09)*.0125*dt);camera.position.copy(controls.target).add(o);}const t=controls.target;t.set(clamp(t.x,-110,120),clamp(t.y,.5,40),clamp(t.z,-90,70));controls.update(dt);if(camera.position.y<1.4)camera.position.y=1.4;}
      near=lerp(near,chase?1:0,Math.min(1,dt*3));
    },
    dispose(){controls.dispose();}};
}
