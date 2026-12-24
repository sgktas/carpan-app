import {filterFrom,filterQuery} from './tx-filter';

/** A view is a name for one filter. The filter is kept in the spelling of its link, so equal filters are equal texts. */
export type SavedView={id:string;name:string;filter:string};
/** The same for everyone. Labels are Turkish source texts; the English ones live in i18n/terminal-en.json. */
export const READY_VIEWS=[
  {id:'large',label:'Büyük transferler',filter:'type=transfer&token=usdc&min=10000'},
  {id:'failed',label:'Başarısızlar',filter:'result=failed'},
  {id:'create',label:'Yeni kontratlar',filter:'type=create'},
  // The type "bridge" holds arrivals only.
  {id:'bridge',label:'Köprüden gelenler',filter:'type=bridge'},
] as const;
export const MOST_VIEWS=20,LONGEST_NAME=40;

/** The name on one line, or null when it cannot be one: empty, too long or without anything to see. */
export function viewName(text:unknown):string|null{
  if(typeof text!=='string')return null;
  const name=text.replace(/[\s\p{Cc}]+/gu,' ').trim();
  return name.length<=LONGEST_NAME&&/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)?name:null;
}
/** Only the one spelling that the page writes: a part that would be dropped must not come back as a wider view. */
export function viewFilter(text:unknown):string|null{
  return typeof text==='string'&&text!==''&&text.length<=300&&filterQuery(filterFrom(new URLSearchParams(text)))===text?text:null;
}
