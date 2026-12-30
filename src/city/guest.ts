import {HOUSE,type CityBuilding,type CityGuest} from './contract';

/** The guest as the page knows it: `unread` when the server did not tell about it. */
export type Guest=CityGuest&{unread?:true};
const same=(a:string,b:string|null)=>a.toLowerCase()===b?.toLowerCase();
/** Every address has one place: the reader's house, one of the buildings of the list, or that of the guest. */
export function placeFor(address:string,buildings:readonly CityBuilding[],/** The address of the reader's house. */home:string|null):{slot:number}|{guest:string}{
  if(same(address,home))return {slot:HOUSE};const building=buildings.find(item=>same(item.address,address));return building?{slot:building.slot}:{guest:address.toLowerCase()};
}
/** Who stands in the one place that is free: the searched address, otherwise the newest followed one that has no place yet. */
export function guestOf(searched:string|null,/** Newest first. */followed:readonly string[],buildings:readonly CityBuilding[],home:string|null):string|null{
  for(const address of [searched,...followed]){const place=address&&placeFor(address,buildings,home);if(place&&'guest' in place)return place.guest;}return null;
}
/** The building that a link names. */
export function addressIn(search:string):string|null{const value=new URLSearchParams(search).get('building')?.toLowerCase()??'';return /^0x[0-9a-f]{40}$/.test(value)?value:null;}
/** The address of the page with a building or without one. The language of a link stays. */
export function cityPath(search:string,building:string|null):string{
  const lang=new URLSearchParams(search).get('lang'),parts=[...(lang?[`lang=${encodeURIComponent(lang)}`]:[]),...(building?[`building=${building}`]:[])];return `/city${parts.length?`?${parts.join('&')}`:''}`;
}
