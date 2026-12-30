import {GUEST,HOUSE,type CityBuilding,type CityChange,type CityEvent} from './contract';
import type {CityLanguage} from './language';
import {amount,nameOf,number,words} from './words';

/** What rides above the reader's own payment; null when no money came or left. */
export function ownLabel(event:CityEvent,language:CityLanguage):string|null{
  const sum=amount(event,language);if(!sum||!event.own||event.own.way==='act')return null;const turkish=language==='tr';return event.own.way==='in'?turkish?`Sana ${sum}`:`To you: ${sum}`:turkish?`Senden ${sum}`:`From you: ${sum}`;
}
/** What a building's roof says about the last day; null when nothing stands out. */
function markOf({slot,count}:CityBuilding,changed:CityChange|null|undefined,language:CityLanguage):string|null{
  const w=words(language);if(changed?.fresh?.slot===slot)return w.fresh;if(changed?.grown?.slot!==slot)return null;
  const {was}=changed.grown,percent=was?Math.round(((count??0)/was-1)*100):0;return percent<1?w.grown:language==='tr'?`+%${number(percent,language)}`:`+${number(percent,language)}%`;
}
/** What stands on the roof. A name that only the contract gives itself never stands alone. The building that somebody searched for always says who it is. */
export function signOf(building:CityBuilding,language:CityLanguage,changed?:CityChange|null,/** The reader follows it. */mine=false):{name:string;note:string|null}|null{
  if(building.slot===HOUSE)return {name:words(language).house,note:null};
  const mark=[mine?words(language).mine:null,markOf(building,changed,language)].filter(Boolean).join(', ')||null,warning=building.level==='contract'?words(language).contract:null;
  return building.name===null&&!mark&&building.slot!==GUEST?null:{name:nameOf(building,language),note:mark&&warning?`${mark}. ${warning}`:mark??warning};
}
