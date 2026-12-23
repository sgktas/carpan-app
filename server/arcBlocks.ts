import type {BlockAround,TxMovement} from '../src/chain-explorer';
import {arcMovements,arcRpc,type RpcCall} from './arcMovements';

/** A block's neighbours and token movements, read from the Arc node: no explorer credit is spent. */
const SIDE=6,KEEP_MS=600_000,SOON_MS=5000,MOST=200;
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!(value instanceof Error)?value as Record<string,unknown>:{};
const quantity=(value:unknown):number|null=>typeof value==='string'&&/^0x[0-9a-f]{1,13}$/i.test(value)?Number(value):null;

function readBlock(value:unknown):BlockAround['blocks'][number]|null{
  const block=record(value),number=quantity(block.number),seconds=quantity(block.timestamp),used=quantity(block.gasUsed),limit=quantity(block.gasLimit);
  if(number===null||!Array.isArray(block.transactions))return null;
  return {number,timestamp:seconds===null?null:new Date(seconds*1000).toISOString(),count:block.transactions.length,gasPercent:used===null||!limit?null:used/limit*100};
}

async function read(number:number,rpc:RpcCall):Promise<{value:BlockAround;settled:boolean}>{
  const wanted=Array.from({length:SIDE*2+1},(_,i)=>number+SIDE-i).filter(block=>block>=0);
  const [answers,movements]=await Promise.all([
    rpc([{method:'eth_blockNumber',params:[]},...wanted.map(block=>({method:'eth_getBlockByNumber',params:[`0x${block.toString(16)}`,false]}))]),
    arcMovements(number,number,rpc).then(({movements:own}):Record<string,TxMovement[]>|null=>own,()=>null),
  ]);
  const [height,...rows]=answers,failed=rows.filter(row=>row instanceof Error);
  if(failed.length===wanted.length)throw failed[0];
  const blocks=rows.flatMap(row=>readBlock(row)||[]);
  return {value:{head:quantity(height),blocks,movements},settled:blocks.length===wanted.length&&movements!==null};
}

const flights=new Map<string,{until:number;value:Promise<BlockAround>}>();
/** Finished blocks never change, so a complete answer is kept; one from the tip of the chain, or with a part missing, is asked again soon. */
export function blockAround(number:number,rpc:RpcCall=arcRpc):Promise<BlockAround>{
  const key=String(number),old=flights.get(key);
  if(old&&old.until>Date.now())return old.value;
  const flight={until:Infinity,value:read(number,rpc).then(({value,settled})=>{flight.until=Date.now()+(settled?KEEP_MS:SOON_MS);return value;},error=>{flights.delete(key);throw error;})};
  flights.delete(key);flights.set(key,flight);
  if(flights.size>MOST)flights.delete(flights.keys().next().value!);
  return flight.value;
}
