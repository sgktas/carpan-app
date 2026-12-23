import {ARC_ASSETS} from './arc-asset-transfers';

const KNOWN=new Map<string,string>([['0x3600000000000000000000000000000000000000','usdc'],...ARC_ASSETS.map(asset=>[asset.address,asset.symbol.toLowerCase()] as [string,string])]);
/** Letters and signs that pass for the ones used in the known names; i, l and 1 count as one letter. */
const LOOKALIKE:Record<string,string>={'с':'c','ϲ':'c','¢':'c','₵':'c','ѕ':'s','$':'s','е':'e','ε':'e','€':'e','в':'b','β':'b','₿':'b','т':'t','τ':'t','₮':'t','і':'i','ι':'i','ı':'i','l':'i','1':'i','|':'i','ԁ':'d','г':'r','υ':'u','0':'o','5':'s','8':'b'};
/** `v` passes for a u, unless the caller wants it as it is. */
const skeleton=(symbol:string,v='u')=>[...symbol.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{C}\s._-]/gu,'')].map(letter=>letter==='v'?v:LOOKALIKE[letter]||letter);
const NAMES=[...KNOWN.values(),'USD Coin','Euro Coin','Circle Wrapped Bitcoin'].map(name=>skeleton(name));
/** A sign we cannot read may stand for any letter, as long as at least half of the name is spelled out. */
const borrows=(symbol:string)=>{const letters=skeleton(symbol);return NAMES.some(name=>name.length===letters.length&&
  letters.every((letter,i)=>letter===name[i]||!/[a-z0-9]/.test(letter))&&letters.filter((letter,i)=>letter===name[i]).length*2>=name.length);};
/** Latin capitals and small letters, or East Asian writing, never mixed; then digits, currency signs and ordinary separators. */
const LATIN='(?=[\\p{Lu}\\p{Ll}])\\p{Script=Latin}',ASIAN='(?=\\p{Lo})[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}]',REST='[0-9\\p{Sc}._+/-]';
const PLAIN=[new RegExp(`^${LATIN}(?:${LATIN}|${REST})*$`,'u'),new RegExp(`^${ASIAN}(?:${ASIAN}|ー|${REST})*$`,'u')];
/** "000 USDC" next to an amount would read as a larger amount, and "USDC official" as the real one. */
const misleads=(symbol:string)=>!PLAIN.some(form=>form.test(symbol))||borrows(symbol)||[/[^\p{L}\p{N}\p{M}\p{S}]/u,/[^\p{L}\p{N}\p{M}]/u].some(end=>borrows(symbol.split(end)[0]));
/** False when a token's name could mislead: it borrows a known asset's name, or reads like part of the amount beside it. */
export const trustedToken=(token:string,symbol:string)=>KNOWN.has(token)||!symbol||!misleads(symbol);
/** After accents are taken off: plain letters, digits, ordinary separators and East Asian writing. Anything else could stand in for a letter. */
const READABLE=/^[a-z0-9ı\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー!-/:-@[-`{-~]$/u;
/** Known names written with a v for the u. Only letters that begin inside one word and run into the next are a coincidence: "DevRContract", "MevRC1". Hiding an honest name costs little, showing a copy may cost money. */
const borrowsV=(name:string)=>{
  const words=name.replace(/(?<=\s)vs(?=\s)/gu,'').split(/[\s._/+-]+|(?<=[\p{Ll}\p{N}])(?=\p{Lu})/u).map(word=>skeleton(word).filter(sign=>/[a-z0-9]/.test(sign)).join('')).filter(Boolean),text=words.join('');
  const starts=words.map((_,index)=>words.slice(0,index).join('').length);
  return NAMES.some(known=>{
    for(let at=text.indexOf(known.join(''));at>=0;at=text.indexOf(known.join(''),at+1))if(starts.includes(at)||!starts.some(start=>start>at&&start<at+known.length))return true;
    return false;
  });
};
/** A long name is left out when a known name is anywhere in it, when its letters mix scripts, or when it is too long to be one. */
export function trustedName(token:string,name:string):boolean{
  if(KNOWN.has(token))return true;
  if(name.length>60||!name.trim().split(/\s+/).every(word=>PLAIN.some(form=>form.test(word))))return false;
  const signs=skeleton(name,'v'),letters=signs.filter(sign=>/[a-z0-9]/.test(sign)).join('');
  return signs.every(sign=>READABLE.test(sign))&&!NAMES.some(known=>letters.includes(known.join('')))&&!borrowsV(name);
}
