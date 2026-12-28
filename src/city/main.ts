import {cityLanguage,type CityLanguage} from './language';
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
void import('./scene').then(({createCity})=>createCity($<HTMLCanvasElement>('city'))).catch(()=>{});
