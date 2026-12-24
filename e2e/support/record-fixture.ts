import type {LiveTx} from '../../src/chain-explorer';
import {matchesSearch} from '../../src/live-search';
import {KIND_GROUPS,filterFrom,matchesFilter,type KindGroup,type RecordPage} from '../../src/tx-filter';
import {describeTransaction} from '../../src/tx-sentence';
import {FIRST,sample} from './live-fixture';
import {shapeMovements} from '../../server/arcMovements';
import type {Call} from './api';

const movements=shapeMovements(sample.logs,new Map(Object.entries(sample.tokens)));
/** The recorded transactions with their movements, newest first. */
export const recorded:LiveTx[]=sample.transactions.map(tx=>({...tx,movements:movements[tx.hash]||[]})).sort((a,b)=>b.block-a.block||(b.position||0)-(a.position||0));
/** Answers /arc/transactions the way the server does, from the same recorded blocks up to `head`. */
export function recordAnswer(head:number,{hours=24,watched=[] as string[],copies=1}={}){
  return ({path}:Call):RecordPage=>{
    const params=new URL(path,'http://x').searchParams,filter=filterFrom(params),before=Number(params.get('before')||Infinity),all=recorded.filter(tx=>tx.block<=head);
    // More days of the same blocks, for a list longer than a page.
    const rows=Array.from({length:copies},(_,n)=>all.map(tx=>n?{...tx,hash:`0x${n.toString(16).padStart(4,'0')}${tx.hash.slice(6)}`,block:tx.block-n*1000}:tx)).flat();
    const found=rows.filter(tx=>matchesFilter(tx,filter,new Set(watched))&&matchesSearch(tx,{},params.get('q')||'')),start=before===Infinity?0:before,items=found.slice(start,start+100),kinds:Partial<Record<KindGroup,number>>={};
    for(const tx of rows){const {kind}=describeTransaction(tx),group=KIND_GROUPS.find(item=>(item.kinds as readonly string[]).includes(kind))!.id;kinds[group]=(kinds[group]||0)+1;}
    const toAt=all[0].timestamp!;
    return {items,next:start+100<found.length?String(start+100):null,matched:found.length,total:rows.length,kinds,coverage:{from:FIRST-1000,to:head,fromAt:new Date(Date.parse(toAt)-hours*3600_000).toISOString(),toAt}};
  };
}
