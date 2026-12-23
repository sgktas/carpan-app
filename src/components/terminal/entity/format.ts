import {getLocale} from '../../../i18n/index';
import {amountText} from '../../../tx-sentence';

/** Numbers and times of the detail pages. What is not known is a dash. */
export const whole=(value:unknown):string=>{const number=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;return typeof number==='number'&&Number.isFinite(number)?number.toLocaleString(getLocale()):'—';};
/** An amount of the chain's own USDC, which has 18 decimals. */
export const usdc=(raw:string|null|undefined,decimals=18):string=>raw?`${amountText({raw,decimals,symbol:''},getLocale())} USDC`:'—';
/** A unit price in dollars, as the explorer reports it; null when it has none. */
export const price=(value:unknown):string|null=>{const number=typeof value==='string'&&value?Number(value):value;return typeof number==='number'&&Number.isFinite(number)&&number>0?`$${number.toLocaleString(getLocale(),number<.001?{maximumSignificantDigits:4}:{maximumFractionDigits:number<1?6:2})}`:null;};
const time=(value:string|number|null|undefined,options:Intl.DateTimeFormatOptions)=>{const date=value===null||value===undefined?null:new Date(value);return date&&Number.isFinite(date.getTime())?date.toLocaleString(getLocale(),options):'—';};
export const fullTime=(value:string|number|null|undefined)=>time(value,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const shortTime=(value:string|number|null|undefined)=>time(value,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const clock=(value:string|number|null|undefined)=>time(value,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
/** A record of a whole day carries a UTC date and no clock time; the reader's own zone would move it to another day. */
export const dayOnly=(value:string|number|null|undefined,utc=false)=>time(value,{day:'numeric',month:'short',...(utc?{timeZone:'UTC'}:{})});
export const fullDay=(value:string|number|null|undefined)=>time(value,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
