import * as THREE from 'three';
import {GUEST,HOUSE,type CityBuilding,type CityEvent,type CityGuest,type Counted} from '../contract';
import {loadKit,type Kit} from './assets';
import {createBridge} from './bridge';
import {FONT,createBuildings} from './buildings';
import {createCamera} from './camera';
import {createGround,createRanges,createStage,createWater,type Stage} from './look';
import {LOWEST} from '../quality';
import {createLabels} from './labels';
import {createPicture} from './picture';
import {V,createTraffic,heading,warp,type Car,type Vehicle} from './plan';
import {createVehicles} from './vehicles';

export type Picked={slot:number}|{event:CityEvent}|null;
export type CityScene={
  ready:Promise<void>;/** Settles once the near leaves and the corner shadow are in, or given up. */detailed:Promise<void>;start():void;dispose():void;spawn(event:CityEvent):boolean;train(event:CityEvent):void;warm(seconds:number):void;/** Empties the streets, when the recording starts or ends. */clear():void;
  /** `tall`: long words will stand below the building. */visit(slot:number,tall?:boolean):void;follow(hash:string):void;home():void;setHour(hour:number):void;/** One step down in quality; false when there is none left. */lower():boolean;level():number;
  onPick(listener:(picked:Picked)=>void):void;onFrame(listener:(dt:number)=>void):void;
  inspect():{camera:number[];vehicles:readonly Vehicle[];trains:number;badNumbers:number;/** Roof names on the screen: left, top, right, bottom. */signs:{slot:number;box:readonly number[]|null;at:readonly number[]}[];/** The middle of each cloth on the screen. */flags:{slot:number;at:[number,number]}[];/** The middle of the reader's house on the screen; null while there is none. */house:[number,number]|null;/** The roof of the guest on the screen; null while there is none. */guest:[number,number]|null;/** The same number is the same city, whoever looks at it. */walls:number;geometries:number;textures:number;calls:number;triangles:number};
  /** For pictures and measurements. */
  /** A building from its best side, without signs, flags, words and the reader's house: what is theirs stays on the page. */photo(slot:number,width:number,height:number):HTMLCanvasElement|null;
  draw():void;/** After the language was changed. */rename():void;/** Puts a flag on the buildings with these addresses, in small letters, and takes it off all others. */flag(followed:ReadonlySet<string>):void;/** Puts the reader's own house on the coast road, or the ordinary block back in its place. */house(on:boolean):void;/** Gives an address without a place in the list a building of its own; null takes it away. */guest(building:CityGuest|null):void;/** On a phone the usual view turns to a building, so it stands above the words of the welcome; null turns it back. A computer shows every building already. */greet(slot:number|null):void;/** Where a vehicle is on the screen. */screenOf(hash:string):[number,number]|null;look(u:number,v:number,y:number,az:number,el:number,distance:number):void;
};
type Options={buildings:readonly CityBuilding[];counted:Counted|null;signOf(building:CityBuilding):{name:string;note:string|null}|null;/** Buildings whose signs come first. */marked:readonly number[];/** What the reader follows when the city is built. */followed:ReadonlySet<string>;/** What is written above a payment, into `labels`. */amountOf(event:CityEvent):string|null;/** The same above the reader's own payment. */ownOf(event:CityEvent):string|null;labels:HTMLElement;/** What the reader's house says; it stands above the name of the house. */balloon:HTMLElement;phone:boolean;calm:boolean;level:number;/** Asked for before the rest is known. */kit:Promise<Kit>};
export {loadKit};
export {openCard} from './share';
// Needed only while the city moves, so they come with this code and not with the page.
export {catchUp,createDispatcher} from '../dispatcher';
export {createGovernor} from '../quality';
export {ownLabel,signOf} from '../signs';

/** Frees everything that the scene put on the graphics card. */
function release({scene,renderer,trash}:Stage,extra:readonly THREE.Texture[]){
  const textures=new Set<THREE.Texture>(extra),materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>();
  scene.traverse(item=>{const m=item as THREE.Mesh&{customDepthMaterial?:THREE.Material};if(m.geometry)geometries.add(m.geometry);for(const one of [m.material,m.customDepthMaterial].flat())if(one)materials.add(one);if((m as unknown as THREE.InstancedMesh).isInstancedMesh)(m as unknown as THREE.InstancedMesh).dispose();if((m as unknown as THREE.DirectionalLight).isDirectionalLight)(m as unknown as THREE.DirectionalLight).dispose();});
  for(const m of materials){for(const value of Object.values(m))if((value as THREE.Texture|null)?.isTexture)textures.add(value as THREE.Texture);m.dispose();}
  for(const item of [...geometries,...textures,...trash])item.dispose();scene.clear();renderer.renderLists.dispose();renderer.dispose();
}

export async function createCity(canvas:HTMLCanvasElement,options:Options):Promise<CityScene>{
  const {phone,calm}=options,stage=createStage(canvas,{phone,calm}),{renderer,scene,camera,U,trash}=stage;
  const [kit]=await Promise.all([options.kit.catch(reason=>{release(stage,[]);throw reason;}),document.fonts.load(`650 40px ${FONT}`,'Aığ').catch(()=>[])]);
  performance.mark('city:kit');const slots=new Map(options.buildings.map(b=>[b.address.toLowerCase(),b.slot]));
  createGround(stage,kit);createRanges(stage);const city=createBuildings(stage,kit,options),labels=createLabels(stage,options.labels,options.amountOf,options.ownOf),bridge=createBridge(stage,city,event=>{city.hit(1,1.4);labels.arrived(city.places.find(p=>p.slot===1),event);if(event.own&&city.housed()){city.hit(HOUSE,1.4);labels.arrived(city.places.find(p=>p.slot===HOUSE),event);}}),water=createWater(stage);
  const traffic=createTraffic({phone,seed:1,arrive(car){if(car.slot===null)return;city.hit(car.slot,car.kind==='car'?.4:.9);labels.arrived(city.places.find(p=>p.slot===car.slot),car.event);}}),vehicles=createVehicles(stage,kit,traffic,city),view=createCamera(stage),picture=createPicture(stage);
  stage.reflections();stage.setHour(1,true);

  performance.mark('city:built');
  let level=0,running=0,last=0,beat=0,closed=false,trees:Awaited<ReturnType<typeof import('./detail').createTrees>>|null=null,followed:Car|null=null;
  const picks:((picked:Picked)=>void)[]=[],frames:((dt:number)=>void)[]=[];
  function lower(){if(level>=LOWEST)return false;level++;if(level===2)city.thin();water.every(level>2?4:level>1?2:1);picture.setLevel(level);return true;}
  picture.resize();for(let k=0;k<options.level;k++)lower();

  /* The words on the page keep the roof names and amounts away from themselves. */
  let taken:number[][]=[],occupied:readonly number[][]=[];
  const simulate=(dt:number)=>{U.time.value+=dt;traffic.step(dt);bridge.step(dt);};
  function step(dt:number){
    stage.moveHour(dt);simulate(dt);if(followed&&followed.gone>=1){followed=null;view.home();for(const listen of picks)listen(null);}
    view.step(dt);labels.step(dt,traffic.vehicles(),occupied);vehicles.draw(dt,level,view.near(),followed);city.step(dt,U.time.value,level>1?.55:1);trees?.step(dt,level);water.step(dt);
  }
  /** Over the name of the house, whole and clear of the words; the other names keep away from it. */
  let size=[0,0],over:number[]|null=null;const balloon=options.balloon;
  function speak(){
    const {seen,top}=(city.signs.find(s=>s.userData.slot===HOUSE)?.userData??{}) as {seen?:number[];top?:number|null},half=size[0]/2,was=over;over=null;
    if(size[0]&&city.housed()&&seen&&typeof top==='number'&&seen[0]>0&&seen[0]<innerWidth){
      // On a phone it steps aside, so the name of the next building stays.
      const x=Math.min(Math.max(seen[0]-(phone?38:0),half+10),innerWidth-half-10),y=top-12,box=[x-half,y-size[1],x+half,y+8],near=was?0:6;
      if(Math.abs(seen[0]-x)<half-16&&box[1]>4&&!taken.some(([a,b,c,d])=>box[2]+near>a+14&&box[0]-near<c-14&&box[3]+near>b+10&&box[1]-near<d-10)){over=box;balloon.style.transform=`translate(${(x-half).toFixed(1)}px,${(y-size[1]).toFixed(1)}px)`;balloon.style.setProperty('--tail',`${(seen[0]-x+half).toFixed(1)}px`);}
    }
    balloon.classList.toggle('up',!!over);
  }
  let wait=0;
  function signs(dt:number){if((wait-=dt)<=0){wait=.5;taken=[...document.querySelectorAll('.views,.tools,#find,#caption,#changes>:not(ol),#changes li>*,aside,#site,#hero>*')].map(item=>item.getBoundingClientRect()).filter(r=>r.width>0).map(r=>[r.left-14,r.top-10,r.right+14,r.bottom+10]);size=[balloon.offsetWidth,balloon.offsetHeight];}occupied=city.layoutSigns(dt,innerWidth,innerHeight,over?[over,...taken]:taken);speak();}
  function draw(){if(beat++%(level>1?4:3)===0)renderer.shadowMap.needsUpdate=true;picture.draw(view.near());}
  function frame(now:number){running=requestAnimationFrame(frame);const raw=(now-last)/1000,dt=Math.min(Math.max(raw,0),.06);last=now;step(dt);signs(dt);draw();for(const listen of frames)listen(raw);}
  /** Leaves and corner shadow come once the city moves. */
  async function detail(){
    const more=await import('./detail');if(closed)return;const next=await more.createTrees(stage,kit,city),late=()=>{scene.add(next.group);release(stage,next.textures);};
    // Closed while this was on its way: nothing else would free it.
    if(closed)return late();await picture.compile(next.group);if(closed)return late();trash.push(...next.textures);trees=next;next.show();picture.addShade(()=>more.createShade(stage));
  }

  /* A tap picks the nearest vehicle, otherwise the building behind it. */
  const ray=new THREE.Raycaster(),q=V();let down:[number,number]|null=null;
  const press=(e:PointerEvent)=>{down=[e.clientX,e.clientY];},lift=(e:PointerEvent)=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1),camera);
    const hit=ray.intersectObjects(city.signs.filter(s=>s.visible&&s.material.opacity>.5))[0]??ray.intersectObjects([city.city,...city.props,...city.flags.values(),...city.parts()])[0],reach=hit?hit.distance+3:1e9;let best:Car|null=null,near=phone?28:20;
    for(const car of traffic.vehicles()){q.set(car.x,car.y+.35,car.z);if(q.distanceTo(camera.position)>reach)continue;q.project(camera);if(q.z>1)continue;const d=Math.hypot((q.x*.5+.5)*innerWidth-e.clientX,(-q.y*.5+.5)*innerHeight-e.clientY);if(d<near){near=d;best=car;}}
    const slot=hit?city.slotOf(hit):null,picked:Picked=best?{event:best.event}:slot===null?null:{slot};if(picked)for(const listen of picks)listen(picked);
  };
  const resize=()=>picture.resize();canvas.addEventListener('pointerdown',press);canvas.addEventListener('pointerup',lift);addEventListener('resize',resize);
  function badNumbers(){
    let n=0;const count=(list:ArrayLike<number>,size=list.length)=>{for(let k=0;k<size;k++)if(!Number.isFinite(list[k]))n++;};
    scene.traverse(item=>{const m=item as THREE.InstancedMesh;if(m.geometry?.attributes.position)count(m.geometry.attributes.position.array);if(m.isInstancedMesh)count(m.instanceMatrix.array,m.count*16);});for(const c of traffic.vehicles())count([c.x,c.y,c.z,c.angle]);return n;
  }
  const ready=(async()=>{city.step(1,0,1);await picture.compile();})();

  let settle=()=>{};const detailed=new Promise<void>(done=>{settle=done;});
  return {ready,detailed,level:()=>level,lower,draw,
    start(){if(running||closed)return;view.approach();last=performance.now();running=requestAnimationFrame(frame);void detail().catch(()=>{/* The city stays without the extra detail. */}).then(settle);},
    dispose(){if(closed)return;closed=true;settle();cancelAnimationFrame(running);canvas.removeEventListener('pointerdown',press);canvas.removeEventListener('pointerup',lift);removeEventListener('resize',resize);view.dispose();labels.dispose();balloon.classList.remove('up');picture.dispose();release(stage,kit.textures);},
    spawn(event){const slot=event.to===null?null:slots.get(event.to.toLowerCase())??null,own=city.housed()&&event.own;return own?own.way==='in'?traffic.spawn(event,HOUSE):traffic.spawn(event,slot,HOUSE):traffic.spawn(event,slot);},
    house(on){
      if(closed||on===city.housed())return;city.setHouse(on);view.lower(on);if(on)return;
      labels.forget();for(const car of traffic.vehicles())if(car.event.own){const {own:_,...event}=car.event;car.event=event;}
    },
    guest(next){
      if(closed)return;const to=next?.address.toLowerCase();for(const [address,slot] of slots)if(slot===GUEST)slots.delete(address);
      // Whoever was on the way to another address drives on, but arrives at nobody.
      for(const car of traffic.vehicles())if(car.slot===GUEST&&car.event.to?.toLowerCase()!==to)car.slot=null;
      city.setGuest(next);if(to&&!slots.has(to))slots.set(to,GUEST);
    },
    greet(slot){if(!closed)view.greet(city.places.find(p=>p.slot===slot)??null);},
    train:event=>bridge.call(event),
    warm(seconds){for(let t=0;t<seconds;t+=.1)simulate(.1);labels.clear();},clear(){traffic.clear();bridge.clear();labels.clear();if(followed){followed=null;view.home();for(const listen of picks)listen(null);}},
    visit(slot,tall){const place=city.places.find(p=>p.slot===slot);if(!place)return;followed=null;city.open(slot);view.visit(place,tall);},
    follow(hash){const car=traffic.vehicles().find(c=>c.event.hash===hash);if(!car)return;city.open(null);followed=car;view.follow(car);},
    home(){followed=null;city.open(null);view.home();},setHour(hour){stage.setHour(hour);},
    onPick(listener){picks.push(listener);},onFrame(listener){frames.push(listener);},
    photo(slot,width,height){
      const p=slot===HOUSE||slot===GUEST?undefined:city.places.find(item=>item.slot===slot);if(!p||closed)return null;const copy=document.createElement('canvas');copy.width=width;copy.height=height;const back=view.keep(),fov=camera.fov,signs=city.signs.map(s=>s.visible);
      camera.fov=30;picture.resize(width,height,1);const d=Math.max(34,p.h*1.95+16),az=.56;view.place(V(p.x-Math.cos(az)*d*.19,p.h*.5,p.z+Math.sin(az)*d*.19),az,.24,d);camera.updateMatrixWorld();for(const s of city.signs)s.visible=false;for(const f of city.flags.values())f.visible=false;city.showHouse(false);city.showGuest(false);vehicles.draw(0,level,0,null);renderer.shadowMap.needsUpdate=true;water.fresh();picture.draw(0);
      copy.getContext('2d')!.drawImage(canvas,0,0,width,height);camera.fov=fov;picture.resize();back();city.signs.forEach((s,k)=>{s.visible=signs[k];});for(const f of city.flags.values())f.visible=true;city.showHouse(city.housed());city.showGuest(true);renderer.shadowMap.needsUpdate=true;water.fresh();draw();return copy;
    },
    rename:()=>{if(!closed)city.writeSigns();},flag(followed){if(!closed)city.flag(followed);},
    screenOf(hash){const car=traffic.vehicles().find(c=>c.event.hash===hash);if(!car)return null;q.set(car.x,car.y+.35,car.z).project(camera);return q.z<1?[(q.x*.5+.5)*innerWidth,(.5-q.y*.5)*innerHeight]:null;},
    look(u,v,y,az,el,distance){const [x,z]=warp(u,v);view.hold([V(x,y,z),az+heading(u,v),el,distance]);},
    inspect(){const {memory,render}=renderer.info;return {camera:camera.position.toArray(),vehicles:traffic.vehicles(),trains:bridge.waiting(),badNumbers:closed?0:badNumbers(),signs:city.signs.map(s=>({slot:s.userData.slot as number,box:s.userData.box as number[]|null,at:s.userData.seen as number[]})),flags:[...city.flags].map(([slot,f])=>{f.children[1].localToWorld(q.set(1.5,0,0)).project(camera);return {slot,at:[(q.x*.5+.5)*innerWidth,(.5-q.y*.5)*innerHeight]};}),house:(()=>{const p=city.places.find(item=>item.slot===HOUSE)!;if(!city.housed())return null;q.set(p.x,2,p.z).project(camera);return [(q.x*.5+.5)*innerWidth,(.5-q.y*.5)*innerHeight];})(),guest:(()=>{const p=city.places.find(item=>item.slot===GUEST);if(!p)return null;q.set(p.x,p.h,p.z).project(camera);return [(q.x*.5+.5)*innerWidth,(.5-q.y*.5)*innerHeight];})(),walls:city.print(),geometries:memory.geometries,textures:memory.textures,calls:render.calls,triangles:render.triangles};}};
}
