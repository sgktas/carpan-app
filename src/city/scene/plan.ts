import {kindOf,type VehicleKind} from '../traffic';
import {CatmullRomCurve3,Vector3} from 'three';
import {GUEST,HOUSE,type CityEvent,type Counted} from '../contract';

/** The street plan and everything that drives on it. No WebGL here, so the tests can drive the whole city. */
export const TAU=Math.PI*2,V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
export const lerp=(a:number,b:number,t:number)=>a+(b-a)*t,clamp=(value:number,low:number,high:number)=>Math.max(low,Math.min(high,value));
export const smoothstep=(x:number,low:number,high:number)=>{const t=clamp((x-low)/(high-low),0,1);return t*t*(3-2*t);};
export type Random=()=>number;
export function rng(seed:number):Random{let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export const hash=(text:string)=>{let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return h>>>0;};
export const pick=<T,>(list:readonly T[],random:Random):T=>list[Math.floor(random()*list.length)];
export const n2=(x:number,y:number)=>{const h=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s);},i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);return lerp(lerp(h(i,j),h(i+1,j),u),lerp(h(i,j+1),h(i+1,j+1),u),v);};
export const fbm=(x:number,y:number)=>.5*n2(x,y)+.27*n2(x*2.1+7,y*2.1)+.15*n2(x*4.3,y*4.3+3)+.08*n2(x*9,y*9);

/* A street grid bent along the shore: u runs along the coast, v towards the sea. */
export const UL=[-60,-43,-27,-11,5,21,37,53,69,86,103],VL=[-62,-45,-29,-13,3,18,33];
export const UW=UL.map((_,k)=>k===0||k===4||k===7?3.7:2.15),VW=VL.map((_,k)=>k===6||k===3?3.7:2.15);
export const UEND=132,VEND=-92;
const WALK=1.25,BAY=150;
export const warp=(u:number,v:number):[number,number]=>{const a=u/BAY+.05*Math.sin(v*.032+.4),r=BAY-v-7*Math.sin(u*.03+.6);return [r*Math.sin(a),BAY-r*Math.cos(a)];};
export const at3=(u:number,v:number,y=0)=>{const [x,z]=warp(u,v);return V(x,y,z);};
/** The turn that lines x up with the coast. */
export const heading=(u:number,v:number)=>{const a=warp(u-.5,v),b=warp(u+.5,v);return Math.atan2(-(b[1]-a[1]),b[0]-a[0]);};
const smin=(a:number,b:number,k:number)=>{const h=clamp(.5+.5*(b-a)/k,0,1);return lerp(b,a,h)-k*h*(1-h);};
export const front=(u:number)=>44+23*Math.exp(-Math.pow((u+31)/11,4))+2.4*Math.sin(u*.05+.4);
export const shore=(u:number,v:number)=>smin(front(u)-v,u+66,9);
export const hill=(u:number,v:number)=>{const a=Math.max((-v-90)/75,(u-128)/75,0),s=smoothstep(shore(u,v),0,26);return s*(smoothstep(a,0,1)*(4+34*fbm(u*.018+3,v*.018))+a*4);};

/** `kind` 1 is a square, 2 a park. */
export type Cell={i:number;j:number;u0:number;u1:number;v0:number;v1:number;u:number;v:number;kind:0|1|2;taken:boolean};
export const cells:Cell[]=[];
for(let i=0;i<UL.length-1;i++)for(let j=0;j<VL.length-1;j++){const u0=UL[i]+UW[i]+WALK,u1=UL[i+1]-UW[i+1]-WALK,v0=VL[j]+VW[j]+WALK,v1=VL[j+1]-VW[j+1]-WALK;cells.push({i,j,u0,u1,v0,v1,u:(u0+u1)/2,v:(v0+v1)/2,kind:0,taken:false});}
export const cell=(i:number,j:number)=>cells.find(c=>c.i===i&&c.j===j)!;
/** Slots 0, 1 and 2 are the mint, the station and the arch. */
const LANDMARKS=[cell(4,4),cell(0,2),cell(1,5)];LANDMARKS[0].taken=LANDMARKS[1].taken=true;
export const PARKS=[[2,4],[6,3],[8,2],[1,3]].map(([i,j])=>cell(i,j));PARKS.forEach(c=>{c.kind=2;});[cell(4,5),cell(4,4)].forEach(c=>{c.kind=1;});
const centre=(c:Cell)=>Math.hypot(c.i-4.1,(c.j-1.7)*1.25);
/** The 18 tower places, from the centre out. */
export const TOWERS=cells.filter(c=>!c.taken&&!c.kind&&c.j<=3&&c.i>=1&&c.i<=8).sort((a,b)=>centre(a)-centre(b)).slice(0,18);TOWERS.forEach(c=>{c.taken=true;});
export const HOUSES=cells.filter(c=>!c.taken&&!c.kind);
/** Slots 3–20 to tower places 0–17: the busiest address takes the centre and the known names stand between the busy ones. */
export const towerOf=(slot:number)=>slot<10?(slot-3)*2+1:slot<18?(slot-10)*2:slot-3;
/** The place of the reader's own house: an ordinary block on the coast road, seen first on a phone and on a computer. */
const HOME_CELL=cell(3,5);
/** The place of the building that somebody searched for: an ordinary block on the same road, on the other side of the square. */
const GUEST_CELL=cell(5,5);
export const cellOf=(slot:number)=>slot===HOUSE?HOME_CELL:slot===GUEST?GUEST_CELL:slot<3?LANDMARKS[slot]:TOWERS[towerOf(slot)];
/** The look was drawn for a count of 562 seconds; the rate keeps a whole day just as tall. */
export function heightOf(count:number|null,counted:Counted|null):number{
  const span=counted?counted.to-counted.from:0,rate=count&&span>0?count/span*562:0;return rate>1?9+4.9*Math.log(rate):9;
}

/* The railway over the water, and beside it a narrow road for money that leaves. */
export const rail=new CatmullRomCurve3([at3(-47,-21,3.3),at3(-58,-21,3.3),at3(-72,-21,4),V(-108,6,-20),V(-148,7,-38),V(-196,7,-62),V(-256,6.6,-96),V(-340,6,-150),V(-450,6,-225)],false,'centripetal');
export const railLength=rail.getLength(),railAt=(s:number)=>rail.getPointAt(clamp(s/railLength,0,1)),railTurn=(s:number)=>rail.getTangentAt(clamp(s/railLength,0,1));
export const beside=(s:number,offset:number)=>{const d=railTurn(s);return V(-d.z,0,d.x).normalize().multiplyScalar(offset);};
const OUT_U=UL[0]-2.15,OUT_V=-56;
/** Where the ramp meets the bridge, along the railway. */
export const OUT_JOIN=58;
/** From the coast road up a ramp over the quay and along the railway to the horizon, one point for each unit. */
export const outRoad:Vector3[]=(()=>{
  const p=[at3(OUT_U,OUT_V),V(-94.2,.05,-37.6),V(-93.7,.45,-34.4),V(-93.5,1.1,-30.8)],turn=6.5,height=(t:number)=>lerp(1.75,railAt(OUT_JOIN).y-.14,t);
  for(let k=0;k<=8;k++){const a=k/8*TAU/3;p.push(V(-93.5-turn+turn*Math.cos(a),height(k/8.6),-27+turn*1.05*Math.sin(a)));}
  for(let s=OUT_JOIN;s<railLength-1;s+=8)p.push(railAt(s).add(beside(s,3)).add(V(0,-.14,0)));
  const curve=new CatmullRomCurve3(p,false,'centripetal'),n=Math.round(curve.getLength());return curve.getSpacedPoints(n);
})();

export {HOUSE,kindOf,type VehicleKind};
export type Vehicle={event:CityEvent;kind:VehicleKind;slot:number|null;x:number;z:number;/** Height of the road under it. */y:number;angle:number;state:'moving'|'stopped'|'parked'|'leaving'};
type Route={points:number[][];len:number[];total:number;stops:[number,0|1,number,number][];space:string|null;through:boolean};
/** What the drawing needs besides the public fields. */
export type Car=Vehicle&{seed:number;ok:boolean;route:Route;s:number;k:number;v:number;top:number;age:number;/** 0 to 1 while it fades out. */gone:number;stopAt:number;wait:number;park:number;jam:number;/** Seconds left in which it drives out of a jam without waiting for others. */free:number;brake:boolean};
export const CAP:Record<VehicleKind,number>={car:300,van:120,truck:60};
export const carScale=(phone:boolean)=>phone?1.75:1.5;
const LANE=.68,TURN=1.5;
/** 1: driving along u. */
const redAt=(time:number,along:0|1,i:number,j:number)=>{const t=(time+((i*5+j*3)%4)*3.5)%15;return along?t>6.6:t<7.5||t>14.1;};
const wideAt=(along:boolean,p:number[])=>along?VW[VL.indexOf(p[1])]:UW[UL.indexOf(p[0])];

/** Lanes, curves and traffic lights along a chain of crossings. `end` is added after the last one. */
function trace(way:number[][],random:Random,end:(offset:number[])=>number[][],space:string|null,through:boolean):Route{
  const seg=way.slice(1).map((q,n)=>[Math.sign(q[0]-way[n][0]),Math.sign(q[1]-way[n][1])]);
  const off=seg.map((d,n)=>{const o=wideAt(!!d[0],way[n])>2.5?(random()<.5?2.15:.8):LANE;return [-d[1]*o,d[0]*o];});
  const corners=[[way[0][0]+off[0][0],way[0][1]+off[0][1]]];
  for(let n=1;n<way.length-1;n++){const q=[way[n][0]+off[n-1][0]+off[n][0],way[n][1]+off[n-1][1]+off[n][1]],a=seg[n-1],b=seg[n];for(let e=0;e<=8;e++){const t=e/8,w=1-t;corners.push([0,1].map(i=>w*w*(q[i]-a[i]*TURN)+2*w*t*q[i]+t*t*(q[i]+b[i]*TURN)));}}
  corners.push(...end(off[off.length-1]));return measure(corners,space,through);
}
function measure(corners:number[][],space:string|null,through:boolean):Route{
  const P:number[][]=[];for(let n=0;n<corners.length-1;n++){const a=corners[n],b=corners[n+1],m=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2));for(let e=0;e<m;e++)P.push([lerp(a[0],b[0],e/m),lerp(a[1],b[1],e/m)]);}P.push(corners[corners.length-1]);
  const points=P.map(p=>[...warp(p[0],p[1]),0]),len=lengths(points),stops:Route['stops']=[];
  for(let n=1;n<P.length;n++){const a=P[n-1],b=P[n],du=b[0]-a[0],dv=b[1]-a[1],along:0|1=Math.abs(du)>Math.abs(dv)?1:0;if(Math.min(Math.abs(du),Math.abs(dv))>.02)continue;
    const X=along?UL:VL,H=along?UW:VW,g=along?0:1;for(let q=0;q<X.length;q++){const l=X[q]-Math.sign(b[g]-a[g])*(H[q]+1.7);if((a[g]-l)*(b[g]-l)<=0&&a[g]!==l){const o=along?VL:UL;let z=0;o.forEach((e,m)=>{if(Math.abs(e-a[1-g])<Math.abs(o[z]-a[1-g]))z=m;});stops.push([len[n-1]+Math.abs(l-a[g]),along,along?q:z,along?z:q]);}}}
  return {points,len,total:len[len.length-1],stops,space,through};
}
const lengths=(points:number[][])=>{const len=[0];for(let n=1;n<points.length;n++)len.push(len[n-1]+Math.hypot(points[n][0]-points[n-1][0],points[n][1]-points[n-1][1]));return len;};

/** To a parking place beside the building. */
function routeTo(random:Random,c:Cell,kind:VehicleKind,used:ReadonlySet<string>):Route{
  const A=random()<.5,j=A?c.j:c.j+1,dir=A?1:-1,near:number[]=[];for(let k=0;k<UL.length;k++)if(A?k<=c.i:k>c.i)near.push(k);
  const k=random()<.62?(A?near[near.length-1]:near[0]):pick(near,random),way:number[][]=[],half=VW[j];let space:string|null=null,ue=lerp(c.u0,c.u1,.15+random()*.7);
  if(kind!=='truck'){const o=Math.floor(random()*4);for(let q=0;q<4&&!space;q++){const id=`${c.i}|${c.j}|${A}|${(q+o)%4}`;if(!used.has(id)){space=id;ue=lerp(c.u0+.4,c.u1-.4,((q+o)%4+.5)/4);}}}
  const back=random()<.74||j===0,seaside=random()<.45&&j!==6;
  if(seaside){let a;do a=Math.floor(random()*UL.length);while(a===k);way.push(...(back?[[UL[a],VEND],[UL[a],VL[6]]]:[[UEND,VL[6]]]),[UL[k],VL[6]],[UL[k],VL[j]]);}
  else if(back&&j>0){let a=Math.floor(random()*UL.length);if(random()<.45)a=k;if(a===k)way.push([UL[k],VEND],[UL[k],VL[j]]);else{const m=Math.floor(random()*j);way.push([UL[a],VEND],[UL[a],VL[m]],[UL[k],VL[m]],[UL[k],VL[j]]);}}
  else{let m;do m=Math.floor(random()*VL.length);while(m===j);way.push([UEND,VL[m]],[UL[k],VL[m]],[UL[k],VL[j]]);}
  way.push([ue,VL[j]]);const kerb=space?half-.3:half-.55;
  return trace(way,random,off=>[[ue-dir*4.2,VL[j]+off[1]],[ue-dir*1.7,VL[j]+dir*kerb],[ue,VL[j]+dir*kerb]],space,false);
}
/** In at one edge of the city and out at another. */
function routeThrough(random:Random):Route{
  const a=Math.floor(random()*UL.length),m=Math.floor(random()*VL.length),r=random();let way:number[][];
  if(r<.4)way=[[UL[a],VEND],[UL[a],VL[m]],[UEND,VL[m]]];else if(r<.8)way=[[UEND,VL[m]],[UL[a],VL[m]],[UL[a],VEND]];
  else{let b;do b=Math.floor(random()*UL.length);while(b===a);way=[[UL[a],VEND],[UL[a],VL[m]],[UL[b],VL[m]],[UL[b],VEND]];}
  const last=way[way.length-1];return trace(way,random,off=>[[last[0]+off[0],last[1]+off[1]]],null,true);
}
/** From the kerb of one building to another building, or out of the city. */
function routeFrom(random:Random,a:Cell,b:Cell|null,kind:VehicleKind,used:ReadonlySet<string>):Route{
  // On the near side of a block the traffic drives along u, on the side of the sea against it.
  const side=(c:Cell,near:boolean)=>({j:near?c.j:c.j+1,dir:near?1:-1,ue:lerp(c.u0,c.u1,.2+random()*.6)}),start=side(a,random()<.5),x=start.dir>0?a.i+1:a.i,kerb=VW[start.j]-.55,rows=(...not:number[])=>pick(VL.map((_,j)=>j).filter(j=>!not.includes(j)),random);
  const lead=(route:Route)=>{const points=[[...warp(start.ue-start.dir*1.2,VL[start.j]+start.dir*kerb),0],...route.points],len=lengths(points),more=len[1];return {...route,points,len,total:len[len.length-1],stops:route.stops.map(([s,...rest]):Route['stops'][number]=>[s+more,...rest])};};
  const way=[[start.ue+start.dir*1.6,VL[start.j]],[UL[x],VL[start.j]]];
  if(!b){const up=start.j>0&&random()<.6;if(up)way.push([UL[x],VEND]);else{const j=rows(start.j);way.push([UL[x],VL[j]],[UEND,VL[j]]);}const last=way[way.length-1];return lead(trace(way,random,off=>[[last[0]+off[0],last[1]+off[1]]],null,true));}
  let end=side(b,random()<.5),k=end.dir>0?b.i:b.i+1;if(k===x&&end.j===start.j){end=side(b,end.dir<0);k=end.dir>0?b.i:b.i+1;}
  if(k!==x){const j=rows(start.j,end.j);way.push([UL[x],VL[j]],[UL[k],VL[j]]);}way.push([UL[k],VL[end.j]],[end.ue,VL[end.j]]);
  let space:string|null=null;if(kind!=='truck')for(let q=0;q<4&&!space;q++){const id=`${b.i}|${b.j}|${end.dir>0}|${q}`;if(!used.has(id)){space=id;end.ue=lerp(b.u0+.4,b.u1-.4,(q+.5)/4);way[way.length-1][0]=end.ue;}}
  const {ue,dir,j}=end,edge=space?VW[j]-.3:VW[j]-.55;return lead(trace(way,random,off=>[[ue-dir*4.2,VL[j]+off[1]],[ue-dir*1.7,VL[j]+dir*edge],[ue,VL[j]+dir*edge]],space,false));
}
function routeOut():Route{
  const city=measure([[OUT_U,VEND],[OUT_U,OUT_V]],null,true),points=[...city.points,...outRoad.slice(1).map(p=>[p.x,p.z,p.y])],len=lengths(points);
  return {...city,points,len,total:len[len.length-1]};
}

/** Longer than any wait at a red light: whoever stands this long is stuck, not queueing. */
const JAM=12,LOOK=3.2;
export type Traffic={/** `from` is the building it starts at; otherwise it comes from outside. */spawn(event:CityEvent,slot:number|null,from?:number|null):boolean;step(dt:number):void;/** Takes every vehicle off the road. */clear():void;vehicles():readonly Car[];red(along:0|1,i:number,j:number):boolean;length(kind:VehicleKind):number};
export function createTraffic(options:{phone:boolean;seed:number;/** A vehicle reached its building. */arrive?(car:Car):void}):Traffic{
  const cars:Car[]=[],used=new Set<string>(),scale=carScale(options.phone),half:Record<VehicleKind,number>={car:.75*scale,van:.98*scale,truck:1.72*scale};let time=0;
  function spawn(event:CityEvent,slot:number|null,from:number|null=null):boolean{
    const kind=kindOf(event);if(cars.filter(car=>car.kind===kind).length>=CAP[kind])return false;
    const seed=hash(event.hash+options.seed),out=event.say==='out';let route:Route|null=null;
    for(let k=0;k<5&&!route;k++){const random=rng(seed+k*7919),next=out?routeOut():from!==null?routeFrom(random,cellOf(from),slot===null?null:cellOf(slot),kind,used):slot===null?routeThrough(random):routeTo(random,cellOf(slot),kind,used),[x,z]=next.points[0];
      if(!cars.some(q=>q.s<6&&!q.gone&&(q.x-x)**2+(q.z-z)**2<(half[q.kind]+half[kind]+.6)**2))route=next;}
    if(!route)return false;if(route.space)used.add(route.space);
    const [a,b]=route.points;
    cars.push({event,kind,slot,x:a[0],z:a[1],y:a[2],angle:Math.atan2(b[0]-a[0],b[1]-a[1]),state:'moving',seed,ok:event.say!=='failed',route,s:0,k:1,v:5,top:(kind==='truck'?4.6:5.6)*(.9+(seed%100)/480),age:0,gone:0,stopAt:.35+(seed%45)/100,wait:0,park:0,jam:0,free:0,brake:false});return true;
  }
  /** Free road before the next vehicle that drives the same way. */
  function ahead(car:Car,list:readonly Car[]):number{
    let best=1e3;const fx=Math.sin(car.angle),fz=Math.cos(car.angle),{points,len}=car.route;
    // Before a turn it also keeps clear of whoever already stands in the street that it turns into.
    let k=car.k;while(k<len.length-1&&len[k]<car.s+LOOK)k++;const a=points[k-1],b=points[k],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,tx=(b[0]-a[0])/l,tz=(b[1]-a[1])/l,turning=tx*fx+tz*fz<.9,part=clamp((car.s+LOOK-len[k-1])/l,0,1),px=lerp(a[0],b[0],part),pz=lerp(a[1],b[1],part);
    for(const other of list){if(other===car||other.gone||!other.route.through&&other.route.total-other.s<1.3)continue;const x=other.x-car.x,z=other.z-car.z;if(x>10||x<-10||z>10||z<-10)continue;
      if(turning&&other.v<1){const u=other.x-px,w=other.z-pz,g=u*tx+w*tz,room=half[car.kind]+half[other.kind];if(Math.abs(u*tz-w*tx)<.7&&g>-room&&g<room&&Math.sin(other.angle)*tx+Math.cos(other.angle)*tz>.5)best=Math.min(best,LOOK+g-room-.3);}
      const f=x*fx+z*fz,aside=Math.abs(x*fz-z*fx),first=()=>list.indexOf(car)<list.indexOf(other);if(f<-.05||f<.05&&(aside>.4||first())||aside>.7||Math.cos(other.angle-car.angle)<.5)continue;
      // Two that merge can stand side by side or each have the other in front: the one that came first goes.
      const ox=Math.sin(other.angle),oz=Math.cos(other.angle);if(-x*ox-z*oz>.05&&Math.abs(x*oz-z*ox)<=.7&&first())continue;
      best=Math.min(best,f-half[car.kind]-half[other.kind]-.3);}
    return best;
  }
  function step(dt:number){
    time+=dt;const run=cars.filter(car=>!car.park&&!car.wait);
    for(let q=cars.length-1;q>=0;q--){const car=cars[q],{points,len,total,stops,through}=car.route;car.age+=dt;const halt=!car.ok&&car.s>=total*car.stopAt;
      if(halt){car.wait+=dt;car.v=0;if(car.wait>16)car.gone+=dt*2;}
      else if(car.park){car.park+=dt;if(car.park>(car.route.space?46:.8))car.gone+=dt*2.5;}
      else if(through&&car.s>=total-.02)car.gone+=dt*2.5;
      else{
        if(car.jam>JAM){car.jam=0;car.free=1.5;}car.free=Math.max(0,car.free-dt);const far=car.free?1e3:ahead(car,run);let light=1e3;for(const [s,along,i,j] of stops){const g=s-car.s;if(g<-.05||g>7)continue;if(redAt(time,along,i,j))light=Math.min(light,g-half[car.kind]+.3);}
        const free=Math.max(0,Math.min(far,light)),top=car.y>3?11:car.top,want=Math.min(top,!through&&total-car.s<3?Math.max(2.4,(total-car.s)*1.8):top,free*3);
        car.brake=want<car.v-.3||car.v<.2;car.v+=clamp(want-car.v,-16*dt,4.5*dt);car.jam=car.v<.15&&far<.5?car.jam+dt:0;car.s=Math.min(total,car.s+Math.max(0,car.v)*dt);
        if(car.s>=total-.02&&!through){car.park=.001;car.brake=false;options.arrive?.(car);}
      }
      car.state=car.gone?'leaving':halt?'stopped':car.park?'parked':'moving';
      if(car.gone>=1){if(car.route.space)used.delete(car.route.space);cars.splice(q,1);continue;}
      while(car.k<len.length-1&&len[car.k]<car.s)car.k++;
      const A=points[car.k-1],D=points[car.k],f=clamp((car.s-len[car.k-1])/Math.max(len[car.k]-len[car.k-1],1e-4),0,1),want=Math.atan2(D[0]-A[0],D[1]-A[1]),turn=Math.atan2(Math.sin(want-car.angle),Math.cos(want-car.angle));
      car.angle=car.age<=dt*1.5?want:car.angle+turn*Math.min(1,dt*(1.5+car.v*1.3));const aside=halt?Math.min(car.wait*1.5,1)*.5:0;
      car.x=lerp(A[0],D[0],f)-Math.cos(car.angle)*aside;car.z=lerp(A[1],D[1],f)+Math.sin(car.angle)*aside;car.y=lerp(A[2],D[2],f);
    }
  }
  return {spawn,step,clear(){cars.length=0;used.clear();},vehicles:()=>cars,red:(along,i,j)=>redAt(time,along,i,j),length:kind=>half[kind]};
}
