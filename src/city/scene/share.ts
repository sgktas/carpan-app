import type {CityBuilding,Counted} from '../contract';
import type {CityLanguage} from '../language';
import {cardOf} from '../card';
import {nameOf} from '../words';
import {FONT} from './buildings';
import type {CityScene} from '.';

/** Shows the picture of a building, to look at and to save. */
export async function openCard(...[scene,building,counted,language]:Parameters<typeof shareCard>){
  const dialog=document.getElementById('share') as HTMLDialogElement,picture=await shareCard(scene,building,counted,language).catch(()=>null);if(!picture||dialog.open)return;const url=URL.createObjectURL(picture),image=dialog.querySelector('img')!,save=dialog.querySelector('a')!;
  image.src=url;const {name,lines}=cardOf(building,counted,language);image.alt=[name,...lines].join(', ');save.href=url;save.download=`carpan-city-${(building.name?nameOf(building,'en'):building.address).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'')}.jpg`;
  dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});dialog.showModal();
}

/** A building with its real number and the day it was counted, 1200 by 630. */
export async function shareCard(scene:Pick<CityScene,'photo'>,building:CityBuilding,counted:Counted|null,language:CityLanguage):Promise<Blob>{
  const w=1200,h=630,card=scene.photo(building.slot,w,h),g=card?.getContext('2d');if(!card||!g)throw Error('No picture of this building');
  const shade=g.createLinearGradient(0,h,0,0);shade.addColorStop(0,'rgba(8,12,22,.82)');shade.addColorStop(.42,'rgba(8,12,22,.3)');shade.addColorStop(.7,'rgba(8,12,22,0)');g.fillStyle=shade;g.fillRect(0,0,w,h);
  const top=g.createLinearGradient(0,0,0,150);top.addColorStop(0,'rgba(8,12,22,.5)');top.addColorStop(1,'rgba(8,12,22,0)');g.fillStyle=top;g.fillRect(0,0,w,150);
  const {name,lines}=cardOf(building,counted,language);g.fillStyle='#fff';let size=82;do{g.font=`600 ${size}px ${FONT}`;size-=3;}while(g.measureText(name).width>w-120);g.fillText(name,60,552-lines.length*46-(lines.length?8:0));
  lines.forEach((line,k)=>{g.font=`450 ${k?26:32}px ${FONT}`;g.fillText(line,60,552-(lines.length-1-k)*46);});
  g.textAlign='right';g.font=`600 28px ${FONT}`;g.fillText('Carpan City',w-60,70);g.font=`450 24px ${FONT}`;g.fillText('carpan.app/city',w-60,104);
  return new Promise((done,fail)=>card.toBlob(blob=>blob?done(blob):fail(Error('The picture could not be written')),'image/jpeg',.92));
}
