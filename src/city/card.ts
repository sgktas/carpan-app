import type {CityBuilding,Counted} from './contract';
import type {CityLanguage} from './language';
import {countLine,nameOf,words} from './words';

/** The words of a building's share card. It leaves the page, so it says itself what is not proven. */
export function cardOf(building:CityBuilding,counted:Counted|null,language:CityLanguage):{name:string;lines:string[]}{
  return {name:nameOf(building,language),lines:[countLine(building,counted,language),building.level==='contract'?words(language).contract:null].filter(line=>line!==null)};
}
