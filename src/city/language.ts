export type CityLanguage='tr'|'en';
const known=(value:unknown):value is CityLanguage=>value==='tr'||value==='en';
/** The link decides, then the choice made on the site, then the browser. The rest of the world reads English. */
export function cityLanguage(explicit:unknown,stored:unknown,browser:readonly string[]):CityLanguage{
  if(known(explicit))return explicit;
  if(known(stored))return stored;
  return /^tr\b/i.test(browser[0]??'')?'tr':'en';
}
