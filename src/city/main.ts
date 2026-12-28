import {cityLanguage,type CityLanguage} from './language';
import type {CityAnswer} from './contract';
import type {CityScene} from './scene';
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
// The picture and the words stand on their own: a city that fails to load leaves them in place.
type Test={level?:number};
const local=['127.0.0.1','localhost'].includes(location.hostname),test:Test=local?(window as unknown as {__cityTest?:Test}).__cityTest??{}:{};
let city:CityScene|null=null;
async function open(){
  const [{createCity},answer]=await Promise.all([import('./scene'),fetch('/api/arc/city',{credentials:'omit'}).then(reply=>reply.ok?reply.json() as Promise<CityAnswer>:null)]);if(!answer)return;
  city=await createCity($<HTMLCanvasElement>('city'),{buildings:answer.buildings,counted:answer.counted,signOf:building=>building.name,phone:innerWidth<760,calm:matchMedia('(prefers-reduced-motion:reduce)').matches,level:test.level??0});
  await city.ready;
  // The picture gives way only once the first frame is on the canvas.
  const drawn=new Promise<void>(done=>city?.onFrame(()=>done()));city.start();await drawn;document.documentElement.classList.add('moving');
}
// Read by the browser tests, which run against the real build on this computer.
if(local)Object.assign(window,{__city:{get city(){return city;},open,draw:()=>city?.draw(),close(){const old=city;city=null;document.documentElement.classList.remove('moving');old?.dispose();const {geometries=0,textures=0}=old?.inspect()??{};return {geometries,textures};}}});
void open().catch(()=>{});
