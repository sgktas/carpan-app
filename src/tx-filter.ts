import {ARC_ASSETS} from './arc-asset-transfers';
import type {LiveTx} from './chain-explorer';
import {describeTransaction,type TxSentence} from './tx-sentence';

/** What the live list can be narrowed to. The record on the server and the screen ask the same questions here. Nothing here reads anything. */
type Kind=TxSentence['kind'];
/** Labels are Turkish source texts; the English ones live in i18n/terminal-en.json. */
export const KIND_GROUPS=[
  {id:'transfer',label:'Transfer',kinds:['send','move','receive']},
  {id:'swap',label:'Takas',kinds:['swap','deposit']},
  {id:'bridge',label:'Köprü',kinds:['bridge']},
  {id:'call',label:'Kontrat çağrısı',kinds:['call','many']},
  {id:'approve',label:'Harcama izni',kinds:['approve']},
  {id:'mint',label:'Basım, yakım, likidite',kinds:['mint','burn','liquidity']},
  {id:'create',label:'Yeni kontrat',kinds:['create']},
] as const satisfies readonly {id:string;label:string;kinds:readonly Kind[]}[];
export type KindGroup=typeof KIND_GROUPS[number]['id'];

const USDC='0x3600000000000000000000000000000000000000',ZERO=`0x${'0'.repeat(40)}`,ADDRESS=/^0x[0-9a-f]{40}$/;
/** Amounts are compared as whole units of the last decimal written here; `raw` is how many decimals a movement carries. */
export const COINS=[
  {key:'usdc',symbol:'USDC',address:USDC,places:6,raw:18},
  {key:'eurc',symbol:'EURC',address:ARC_ASSETS[0].address,places:6,raw:6},
  {key:'btc',symbol:'cirBTC',address:ARC_ASSETS[1].address,places:8,raw:8},
] as const;
export type Coin=typeof COINS[number];
export const coinOf=(token:string):Coin|null=>COINS.find(coin=>coin.address===(token||USDC))||null;

export type Filter={result:'all'|'ok'|'failed';kinds:KindGroup[];/** Address, or empty for every token. */token:string;/** Plain decimal in the chosen token, USDC when none is chosen; empty for no limit. */min:string;
  /** `me` and `watch` need an account. */who:'all'|'me'|'watch'|string};
export const EMPTY_FILTER:Filter={result:'all',kinds:[],token:'',min:'',who:'all'};

/** One spelling for each filter: parts that cannot hold together fall away, so equal filters give equal links. */
export function tidyFilter({result,kinds,token,min,who}:Filter):Filter{
  const base={result,who:['all','me','watch'].includes(who)||ADDRESS.test(who)?who:'all'};
  // A failed transaction moved no money.
  if(result==='failed')return {...EMPTY_FILTER,...base};
  const coin=coinOf(token),typed=/^0*(\d{1,12})(?:\.(\d*))?$/.exec(min),part=typed&&coin?(typed[2]||'').slice(0,coin.places).replace(/0+$/,''):'';
  const amount=typed&&coin?typed[1]+(part?`.${part}`:''):'';
  return {...base,kinds:KIND_GROUPS.map(group=>group.id).filter(id=>kinds.includes(id)),token,min:Number(amount)>0?amount:''};
}
export function filterFrom(params:URLSearchParams):Filter{
  const text=(name:string)=>(params.get(name)||'').trim().toLowerCase(),token=text('token'),result=text('result');
  return tidyFilter({result:result==='ok'||result==='failed'?result:'all',kinds:text('type').split(',') as KindGroup[],
    token:COINS.find(coin=>coin.symbol.toLowerCase()===token)?.address||(ADDRESS.test(token)?token:''),min:text('min'),who:text('who')||'all'});
}
export function filterQuery(filter:Filter):string{
  const {result,kinds,token,min,who}=tidyFilter(filter),coin=token&&coinOf(token);
  return [result!=='all'&&`result=${result}`,kinds.length&&`type=${kinds.join(',')}`,token&&`token=${coin?coin.symbol.toLowerCase():token}`,min&&`min=${min}`,who!=='all'&&`who=${who}`].filter(Boolean).join('&');
}
/** The names of the filter in a link; the other parts of the link are not its business. */
export const FILTER_KEYS=['result','type','token','min','who'] as const;
export const isActive=(filter:Filter)=>filterQuery(filter)!=='';
export const activeCount=({result,kinds,token,min,who}:Filter)=>Number(result!=='all')+kinds.length+Number(!!token)+Number(!!min)+Number(who!=='all');

export function minimumUnits({token,min}:Filter):{coin:Coin['key'];units:number}|null{
  const coin=coinOf(token);if(!min||!coin)return null;
  const [whole,part='']=min.split('.');return {coin:coin.key,units:Number(BigInt(whole+part.slice(0,coin.places).padEnd(coin.places,'0')))};
}

export type Told=Record<Coin['key'],number>&{/** The sentence names no amount: these are the largest single movements. */largest:boolean};
const MOST=BigInt(Number.MAX_SAFE_INTEGER);
/** The amounts a reader sees in the sentence. Only a sentence without any falls back to the largest movement. */
export function toldAmounts(tx:LiveTx,sentence=describeTransaction(tx)):Told{
  const told:Told={usdc:0,eurc:0,btc:0,largest:false};if(tx.ok===false)return told;
  const written=sentence.parts.flatMap(part=>part.type==='amount'?[part.movement]:[]),from=written.length?written:tx.movements||[];
  for(const coin of COINS){
    const units=from.reduce((most,item)=>{const size=item.token===coin.address&&item.nftId===null&&item.raw?BigInt(item.raw)/10n**BigInt(coin.raw-coin.places):0n;return size>most?size:most;},0n);
    told[coin.key]=Number(units>MOST?MOST:units);
  }
  told.largest=!written.length&&COINS.some(coin=>told[coin.key]>0);
  return told;
}
export function tokensOf(tx:LiveTx,sentence=describeTransaction(tx)):Set<string>{
  const tokens=new Set((tx.movements||[]).map(item=>item.token));
  if(sentence.kind==='approve'&&tx.to)tokens.add(tx.to);
  if(sentence.kind==='send'&&toldAmounts(tx,sentence).usdc>0)tokens.add(USDC);
  return tokens;
}
export function partiesOf(tx:LiveTx):Set<string>{
  const parties=new Set([tx.from,tx.to,tx.created,...(tx.movements||[]).flatMap(item=>[item.from,item.to])].filter((address):address is string=>!!address));
  parties.delete(ZERO);return parties;
}
/** `mine` holds the addresses that `me` or `watch` stand for. */
export function matchesFilter(tx:LiveTx,filter:Filter,mine:ReadonlySet<string>|null):boolean{
  const {result,kinds,token,who}=filter,sentence=describeTransaction(tx),least=minimumUnits(filter);
  if(result!=='all'&&tx.ok!==(result==='ok'))return false;
  if(kinds.length&&!KIND_GROUPS.some(group=>kinds.includes(group.id)&&(group.kinds as readonly Kind[]).includes(sentence.kind)))return false;
  if(token&&!tokensOf(tx,sentence).has(token))return false;
  if(least&&toldAmounts(tx,sentence)[least.coin]<least.units)return false;
  if(who==='all')return true;
  const parties=partiesOf(tx);return who==='me'||who==='watch'?[...mine||[]].some(address=>parties.has(address)):parties.has(who);
}

/** Which blocks an answer really covers, without a break. */
export type Coverage={from:number;to:number;fromAt:string;toAt:string};
export const RECORD_HOURS=24;
/** The covered time in words, always rounded down. Ten seconds are forgiven, because a block may begin a moment after the full day does. */
export function spanOf({fromAt,toAt}:Pick<Coverage,'fromAt'|'toAt'>):{text:string;values:number[]}{
  const seconds=(Date.parse(toAt)-Date.parse(fromAt))/1000,minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60),rest=minutes%60;
  if(seconds>=RECORD_HOURS*3600-10)return {text:`son ${RECORD_HOURS} saat`,values:[]};
  if(minutes<1)return {text:'son 1 dakikadan kısa süre',values:[]};
  return !hours?{text:'son {0} dakika',values:[minutes]}:rest?{text:'son {0} saat {1} dakika',values:[hours,rest]}:{text:'son {0} saat',values:[hours]};
}

/** One page of the record. `kinds` and `total` describe the whole span, without the filter. */
export type RecordPage={items:LiveTx[];next:string|null;matched:number;total:number;kinds:Partial<Record<KindGroup,number>>;coverage:Coverage};
