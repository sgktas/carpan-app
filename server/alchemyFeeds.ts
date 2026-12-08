import {alchemyEnabled,alchemyRpcBatch,AlchemyError,type AlchemyEnv,type AlchemyFetch} from './alchemy';
import {ARC_USDC} from '../src/arc-wallet';
import {ARC_BRIDGES} from '../src/arc-bridges';
import type {ExplorerRow} from '../src/chain-explorer';

/**
 * Last-resort Arc sources for the two polled Terminal sections, used only after both Blockscout PRO
 * and the public explorer failed. Rows are shaped like explorer rows so the existing normalizers and
 * decoders run unchanged. Display only: nothing here feeds Finance records or alerts.
 * Alchemy's free tier limits eth_getLogs to 10 blocks, so the bridge backup finds USDC burns and
 * mints with the Transfers API and decodes the CCTP events from each transaction's receipt.
 */
const ZERO='0x0000000000000000000000000000000000000000';
const HASH=/^0x[0-9a-f]{64}$/i,ADDRESS=/^0x[0-9a-f]{40}$/i,HEX=/^0x[0-9a-f]{1,64}$/i;
const lower=(v:unknown)=>typeof v==='string'&&ADDRESS.test(v)?v.toLowerCase():null;
type Transfer={hash:string;block:number;timestamp:string|null;from:string|null;to:string|null;token:string;symbol:string;decimals:number|null;raw:string;logIndex:number|null};

function parseTransfers(result:unknown):Transfer[]{
 const list=result&&typeof result==='object'&&Array.isArray((result as {transfers?:unknown}).transfers)?(result as {transfers:unknown[]}).transfers:null;
 if(!list||list.length>100)throw new AlchemyError('Unexpected transfers response.','bad_response');
 return list.flatMap(value=>{
  const t=(value&&typeof value==='object'?value:{}) as Record<string,unknown>,raw=(t.rawContract&&typeof t.rawContract==='object'?t.rawContract:{}) as Record<string,unknown>,meta=(t.metadata&&typeof t.metadata==='object'?t.metadata:{}) as Record<string,unknown>;
  const token=lower(raw.address);
  if(typeof t.hash!=='string'||!HASH.test(t.hash)||typeof t.blockNum!=='string'||!HEX.test(t.blockNum)||!token||typeof raw.value!=='string'||!HEX.test(raw.value))return [];
  const decimals=typeof raw.decimal==='string'&&HEX.test(raw.decimal)?Number(BigInt(raw.decimal)):null;
  const logIndex=typeof t.uniqueId==='string'?Number(/:log:(\d+)$/.exec(t.uniqueId)?.[1]??NaN):NaN;
  const stamp=typeof meta.blockTimestamp==='string'&&Number.isFinite(Date.parse(meta.blockTimestamp))?new Date(meta.blockTimestamp).toISOString():null;
  return [{hash:t.hash.toLowerCase(),block:Number(BigInt(t.blockNum)),timestamp:stamp,from:lower(t.from),to:lower(t.to),token,symbol:typeof t.asset==='string'?t.asset.slice(0,24):'',decimals:decimals!==null&&decimals<=36?decimals:null,raw:BigInt(raw.value).toString(),logIndex:Number.isSafeInteger(logIndex)?logIndex:null}];
 });
}
const transferFilter=(extra:Record<string,unknown>,count:number)=>({fromBlock:'0x0',toBlock:'latest',category:['erc20'],order:'desc',maxCount:`0x${count.toString(16)}`,withMetadata:true,excludeZeroValue:true,...extra});

/** Newest ERC-20 transfers on Arc (optionally one token), shaped like Blockscout /token-transfers items. */
export async function alchemyArcTransferItems(options:{token?:string}={},env:AlchemyEnv=process.env,fetcher?:AlchemyFetch):Promise<Record<string,unknown>[]>{
 if(!alchemyEnabled(env))throw new AlchemyError('Alchemy is not configured.','disabled');
 if(options.token&&!ADDRESS.test(options.token))throw new AlchemyError('Invalid token.','invalid');
 const [result]=await alchemyRpcBatch([{method:'alchemy_getAssetTransfers',params:[transferFilter(options.token?{contractAddresses:[options.token.toLowerCase()]}:{},50)]}],env,fetcher);
 return parseTransfers(result).map(t=>({type:'token_transfer',token_type:'ERC-20',transaction_hash:t.hash,block_number:t.block,timestamp:t.timestamp,log_index:t.logIndex,
  from:{hash:t.from},to:{hash:t.to},token:{address_hash:t.token,symbol:t.symbol,decimals:t.decimals===null?null:String(t.decimals),type:'ERC-20'},total:{value:t.raw,decimals:t.decimals===null?null:String(t.decimals)}}));
}

const receipts=new Map<string,{logs:{address:string;topics:string[];data:string;logIndex:number}[];block:number}>();
let bridgeCache:{until:number;value:Promise<{messenger:ExplorerRow[];transmitter:ExplorerRow[];fetchedAt:string}>}|null=null;
export function resetAlchemyFeedCache(){receipts.clear();bridgeCache=null;}
type ReceiptLog={address?:unknown;topics?:unknown;data?:unknown;logIndex?:unknown};
function keepReceipt(hash:string,value:unknown){
 const r=(value&&typeof value==='object'?value:{}) as {status?:unknown;blockNumber?:unknown;logs?:unknown};
 // Only final, successful receipts are cached; a pending or failed one is fetched again later.
 if(r.status!=='0x1'||typeof r.blockNumber!=='string'||!HEX.test(r.blockNumber)||!Array.isArray(r.logs))return;
 const logs=(r.logs as ReceiptLog[]).flatMap(l=>{const address=lower(l.address);const topics=Array.isArray(l.topics)?l.topics.filter((t):t is string=>typeof t==='string'&&HASH.test(t)):[];
  return address&&typeof l.data==='string'&&/^0x[0-9a-f]*$/i.test(l.data)&&typeof l.logIndex==='string'&&HEX.test(l.logIndex)?[{address,topics,data:l.data,logIndex:Number(BigInt(l.logIndex))}]:[];});
 receipts.set(hash,{logs,block:Number(BigInt(r.blockNumber))});
 if(receipts.size>600)receipts.delete(receipts.keys().next().value!);
}
const BRIDGE_WINDOW_MS=60000;
/** CCTP TokenMessenger/MessageTransmitter logs of recent Arc USDC burns and mints, read from receipts. */
export function alchemyArcBridgeLogs(env:AlchemyEnv=process.env,fetcher?:AlchemyFetch,clock:()=>number=Date.now){
 if(!alchemyEnabled(env))return Promise.reject(new AlchemyError('Alchemy is not configured.','disabled'));
 if(bridgeCache&&bridgeCache.until>clock())return bridgeCache.value;
 const value=(async()=>{
  const usdc=ARC_USDC.toLowerCase(),fetchedAt=new Date(clock()).toISOString();
  const [burns,mints]=await alchemyRpcBatch([
   {method:'alchemy_getAssetTransfers',params:[transferFilter({contractAddresses:[usdc],toAddress:ZERO},25)]},
   {method:'alchemy_getAssetTransfers',params:[transferFilter({contractAddresses:[usdc],fromAddress:ZERO},25)]}],env,fetcher);
  const moves=[...parseTransfers(burns),...parseTransfers(mints)];
  const stamps=new Map(moves.map(m=>[m.hash,m.timestamp]));
  const missing=[...new Set(moves.map(m=>m.hash))].filter(h=>!receipts.has(h));
  for(let i=0;i<missing.length;i+=20){const chunk=missing.slice(i,i+20);const results=await alchemyRpcBatch(chunk.map(h=>({method:'eth_getTransactionReceipt',params:[h]})),env,fetcher);chunk.forEach((h,j)=>keepReceipt(h,results[j]));}
  const rows:ExplorerRow[]=[];
  for(const hash of new Set(moves.map(m=>m.hash))){const r=receipts.get(hash);if(!r)continue;
   for(const log of r.logs){if(log.address!==ARC_BRIDGES[0].address&&log.address!==ARC_BRIDGES[1].address)continue;
    rows.push({id:`5042:logs:${hash}:${log.logIndex}:`,title:'log',address:log.address,from:null,to:null,hash,token:null,symbol:'',raw:null,decimals:null,nftId:null,block:r.block,timestamp:stamps.get(hash)||null,status:null,data:{topics:log.topics,data:log.data}});}}
  return {messenger:rows.filter(r=>r.address===ARC_BRIDGES[0].address),transmitter:rows.filter(r=>r.address===ARC_BRIDGES[1].address),fetchedAt};
 })().catch(error=>{bridgeCache=null;throw error;});
 bridgeCache={until:clock()+BRIDGE_WINDOW_MS,value};return value;
}
