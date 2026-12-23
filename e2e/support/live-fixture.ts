import {readFileSync} from 'node:fs';
import type {ExplorerRow,LiveSnapshot,LiveTx} from '../../src/chain-explorer';
import {shapeMovements} from '../../server/arcMovements';

type Sample={logs:Parameters<typeof shapeMovements>[0];tokens:Record<string,{symbol:string;decimals:number|null}>;transactions:LiveTx[];names:Record<string,[string|null,string|null]>;reasons:Record<string,string>};
/** 120 consecutive real Arc blocks recorded on 22 December 2026, replayed as the answers of /onchain/networks/5042/live. */
export const sample=JSON.parse(readFileSync(new URL('../../server/fixtures/arc-live-20261222.json',import.meta.url),'utf8')) as Sample;
const movements=shapeMovements(sample.logs,new Map(Object.entries(sample.tokens)));
export const FIRST=Math.min(...sample.transactions.map(tx=>tx.block)),LAST=Math.max(...sample.transactions.map(tx=>tx.block));
export const inBlock=(block:number)=>sample.transactions.filter(tx=>tx.block===block);

const row=(id:string,extra:Partial<ExplorerRow>):ExplorerRow=>({id,title:id,address:null,from:null,to:null,hash:null,token:null,symbol:'',raw:null,decimals:null,nftId:null,block:null,timestamp:null,status:null,data:{},...extra});
const party=(address:string|null)=>{if(!address)return null;const [name,program]=sample.names[address]||[null,null];return {hash:address,name,implementations:program?[{name:program}]:[]};};
export function txRow(tx:LiveTx):ExplorerRow{
  const status=tx.ok===null?null:tx.ok?'ok':'error';
  return row(`5042:transactions:${tx.hash}`,{hash:tx.hash,from:tx.from,to:tx.to,raw:tx.value,block:tx.block,timestamp:tx.timestamp,status,data:{hash:tx.hash,status,result:'awaiting_internal_transactions',method:tx.method,raw_input:tx.selector||'0x',value:tx.value,position:tx.position,nonce:tx.nonce,
    fee:{type:'actual',value:tx.fee},gas_used:tx.gasUsed,gas_limit:tx.gasLimit,gas_price:tx.gasPrice,created_contract:tx.created?{hash:tx.created}:null,from:party(tx.from),to:party(tx.to)}});
}
const started=Date.parse(sample.transactions[0].timestamp!);
function blockRow(number:number):ExplorerRow{
  const txs=inBlock(number),gas=txs.reduce((sum,tx)=>sum+Number(tx.gasUsed||0),0);
  return row(`5042:blocks:${number}`,{block:number,timestamp:txs[0]?.timestamp||new Date(started+(number-FIRST)*500).toISOString(),data:{transactions_count:txs.length,gas_used:String(gas),gas_used_percentage:gas/300_000,size:629+txs.length*300}});
}
export type LiveOptions={blocks?:number;withoutMovements?:boolean;drop?:(tx:LiveTx)=>boolean;change?:(tx:LiveTx)=>LiveTx;mode?:string;liveMs?:number;movements?:LiveSnapshot['movements']};
/** What the server would answer when `head` is the newest block. */
export function liveAnswer(head:number,{blocks=20,withoutMovements=false,drop=()=>false,change=tx=>tx,mode='normal',liveMs=700,movements:extra={}}:LiveOptions={}):LiveSnapshot{
  const numbers=Array.from({length:Math.min(blocks,head-FIRST+1)},(_,i)=>head-i),known=sample.transactions.filter(tx=>tx.block<=head&&tx.block>=numbers.at(-1)!);
  return {network:{id:'5042',name:'Arc Mainnet',explorer:'https://explorer.arc.io',isTestnet:false,nativeSymbol:'USDC',nativeDecimals:18},blocks:numbers.map(blockRow),
    transactions:sample.transactions.filter(tx=>tx.block<=head&&!drop(tx)).sort((a,b)=>b.block-a.block||(b.position||0)-(a.position||0)).slice(0,50).map(tx=>txRow(change(tx))),
    stats:{average_block_time:500,gas_prices:{slow:28.68,average:34.23,fast:40.98},network_utilization_percentage:1.811418,total_transactions:'84152258',total_addresses:'5007751',transactions_today:'264566'},
    fetchedAt:'2026-12-22T20:24:05.054Z',source:'Arc',liveMs,mode,failed:[],
    movements:withoutMovements?{}:{...Object.fromEntries(known.flatMap(tx=>movements[tx.hash]?[[tx.hash,movements[tx.hash]]]:[])),...extra},movementBlocks:withoutMovements?null:{from:numbers.at(-1)!,to:head},methods:{}};
}
