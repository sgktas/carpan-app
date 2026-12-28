import sources from './assets/SOURCES.json';
import type {CityLanguage} from './language';
import {words} from './words';

/** What the CC BY licences ask for: author, source, licence and that the work was changed. The other sources ask for nothing. */
export function credits(language:CityLanguage):{text:string;href?:string}[]{
  const w=words(language),owed=sources.items.filter(item=>item.license.startsWith('CC BY'));
  return [{text:`${w.models} `},...owed.flatMap((item,k)=>[...(k?[{text:', '}]:[]),{text:`${item.author} ${w[item.use as 'cars'|'vans'|'trees']}`,href:item.url}]),{text:' ('},{text:owed[0].license,href:owed[0].licenseUrl},{text:'), Poly Haven.'}];
}
