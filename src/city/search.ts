import type {CityBuilding} from './contract';

export type Search={kind:'empty'}|{kind:'address'|'tx'|'block'|'name';value:string};
/** Told apart like in the search of the Terminal, but also inside a pasted explorer link. */
export function readSearch(text:string):Search{
  const value=text.trim();if(!value)return {kind:'empty'};
  const whole=(digits:number)=>new RegExp(`(?:^|[^0-9a-z])(0x[0-9a-f]{${digits}})(?![0-9a-z])`).exec(value.toLowerCase())?.[1],tx=whole(64);if(tx)return {kind:'tx',value:tx};
  const address=whole(40);if(address)return {kind:'address',value:address};
  const block=/^(0|[1-9]\d{0,15})$/.exec(value)?.[1]??/^https?:\/\/\S+\/blocks?\/([1-9]\d{0,15})(?![0-9a-z])/i.exec(value)?.[1];return block?{kind:'block',value:block}:{kind:'name',value};
}
/** Small letters, and the two kinds of i of a Turkish keyboard as one. */
const plain=(text:string)=>text.toLowerCase().replace(/\u0307/g,'').replace(/ı/g,'i').trim();
/** The whole name first, then its beginning, then the beginning of one of its words. */
export function findNamed(text:string,buildings:readonly CityBuilding[]):CityBuilding|null{
  const asked=plain(text);if(asked.length<2)return null;
  const named=buildings.filter(building=>building.name!==null).sort((a,b)=>(b.count??0)-(a.count??0)||a.slot-b.slot).map(building=>({building,name:plain(building.name!)}));
  return (named.find(({name})=>name===asked)??named.find(({name})=>name.startsWith(asked))??named.find(({name})=>name.includes(` ${asked}`)))?.building??null;
}
export function terminalUrl(search:Search):string|null{
  switch(search.kind){case 'address':return `/arc/addresses/${search.value}`;case 'tx':return `/arc/tx/${search.value}`;case 'block':return `/arc/blocks/${search.value}`;default:return null;}
}
