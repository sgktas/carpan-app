import {cityLanguage,type CityLanguage} from './language';
import type {CityAnswer} from './contract';
import type {CityScene} from './scene';
import {createGovernor} from './quality';
import {words,type CityWords} from './words';

const STORED='carpan-language',$=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let stored:unknown=null;try{stored=localStorage.getItem(STORED);}catch{/* Private browsing */}
let language=cityLanguage(new URLSearchParams(location.search).get('lang'),stored,navigator.languages);

function write(){
  const text=words(language);document.documentElement.lang=language;document.title=text.title;
  for(const item of document.querySelectorAll<HTMLElement>('[data-word]'))item.textContent=text[item.dataset.word as keyof CityWords];
  for(const button of document.querySelectorAll<HTMLElement>('[data-language]'))button.setAttribute('aria-pressed',String(button.dataset.language===language));
}
for(const button of document.querySelectorAll<HTMLElement>('[data-language]'))button.addEventListener('click',()=>{
  language=button.dataset.language as CityLanguage;try{localStorage.setItem(STORED,language);}catch{/* Private browsing */}write();
});
write();
const mark=(name:string)=>performance.mark(`city:${name}`);
// The picture and the words stand on their own: a city that cannot be drawn leaves them in place.
void document.querySelector<HTMLImageElement>('#still img')!.decode().catch(()=>{}).then(()=>requestAnimationFrame(()=>mark('picture')));

/** `frame` replaces the time between frames, so the speed of a test computer decides nothing. */
type Test={level?:number;frame?:number};
const local=['127.0.0.1','localhost'].includes(location.hostname),test:Test=local?(window as unknown as {__cityTest?:Test}).__cityTest??{}:{};
const canvas=$<HTMLCanvasElement>('city');let city:CityScene|null=null,lost=false;
function close(){const old=city;city=null;document.documentElement.classList.remove('moving');old?.dispose();return old;}
/** No graphics card, a device that is too slow, or a failed download. */
function withoutScene(){lost=true;close();document.documentElement.classList.add('still');}
async function open(){
  const reply=fetch('/api/arc/city',{credentials:'omit'}).then(answer=>answer.ok?answer.json() as Promise<CityAnswer>:Promise.reject(Error(String(answer.status))));reply.catch(()=>{});
  const {createCity,loadKit}=await import('./scene');mark('code');
  // The models do not wait for the answer.
  const kit=loadKit();kit.catch(()=>{});const answer=await reply,level=test.level??0,governor=createGovernor(level);
  lost=false;const next=await createCity(canvas,{buildings:answer.buildings,counted:answer.counted,signOf:building=>building.name,phone:innerWidth<760,calm:matchMedia('(prefers-reduced-motion:reduce)').matches,level,kit});
  if(lost)return next.dispose();city=next;await next.ready;if(city!==next)return;mark('ready');let clock=0,shown:()=>void=()=>{};const first=new Promise<void>(done=>{shown=done;});
  next.onFrame(raw=>{
    shown();const dt=test.frame??raw;
    // The first seconds still load and compile; they say nothing about the device.
    if((clock+=Math.min(dt,.1))<2)return;const verdict=governor.frame(dt);if(verdict==='lower')next.lower();else if(verdict==='give-up')withoutScene();
  });
  // The picture gives way only once the first frame is on the canvas.
  next.start();await first;mark('moving');document.documentElement.classList.add('moving');
}
canvas.addEventListener('webglcontextlost',withoutScene);
// Read by the browser tests and the measurements, which run against the real build on this computer.
if(local)Object.assign(window,{__city:{get city(){return city;},open,draw:()=>city?.draw(),close(){const {geometries=0,textures=0}=close()?.inspect()??{};return {geometries,textures};}}});
void open().catch(withoutScene);
