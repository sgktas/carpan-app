import type {BridgeFlowSnapshot} from './bridge-flow';
import type {LiveTx} from './chain-explorer';
import {lastFullDay} from './number-format';
import {trustedName,trustedToken} from './token-name';

export type Day={date:string;value:number};

/** The addresses the given transactions went to most often. */
export function mostCalled(txs:LiveTx[],limit:number):{address:string;calls:number;failed:number}[]{
  const map=new Map<string,{address:string;calls:number;failed:number}>();
  for(const {to,ok} of txs)if(to){const item=map.get(to)||{address:to,calls:0,failed:0};item.calls++;if(ok===false)item.failed++;map.set(to,item);}
  return [...map.values()].sort((a,b)=>b.calls-a.calls).slice(0,limit);
}

const number=(value:unknown):number|null=>{const n=typeof value==='number'||typeof value==='string'&&value!==''?Number(value):NaN;return Number.isFinite(n)&&n>=0?n:null;};
export type ListedToken={address:string;symbol:string;name:string;holders:number|null;price:number|null;icon:unknown;trusted:boolean};
export function tokenList(items:{address:string|null;symbol:string;data:Record<string,unknown>}[]):ListedToken[]{
  return items.flatMap(({address,symbol,data})=>address?[{address,symbol,name:typeof data.name==='string'&&trustedName(address.toLowerCase(),data.name)?data.name:'',holders:number(data.holders_count),price:number(data.exchange_rate),icon:data.icon_url,trusted:trustedToken(address.toLowerCase(),symbol)}]:[])
    .sort((a,b)=>(b.holders??-1)-(a.holders??-1));
}

/** The finished days with the busiest and the last of them. Null when there is no finished day. */
export function dailyPanel(days:Day[],now:Date):{days:Day[];last:Day;peak:Day}|null{
  const last=lastFullDay(days,now);if(!last)return null;
  const full=days.filter(day=>day.date<=last.date);
  return {days:full,last,peak:full.reduce((best,day)=>day.value>best.value?day:best)};
}

const usdc=(raw:string)=>Number(raw)/1e6;
/** USDC in and out for the networks that moved most, with the count and the hours behind the totals. */
export function bridgePanel({rows,totals,failed}:BridgeFlowSnapshot){
  const times=rows.flatMap(row=>row.timestamp?[row.timestamp]:[]).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const list=totals.map(item=>({network:item.network,in:usdc(item.inRaw),out:usdc(item.outRaw)})).sort((a,b)=>b.in+b.out-a.in-a.out).slice(0,6);
  return {rows:list,max:Math.max(...list.flatMap(item=>[item.in,item.out]),0),count:totals.reduce((sum,item)=>sum+item.inCount+item.outCount,0),from:times[0]??null,to:times.at(-1)??null,partial:failed.length>0};
}
