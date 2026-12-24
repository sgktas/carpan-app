import type {Database} from 'bun:sqlite';
import type {TxMovement} from '../src/chain-explorer';
import {trustedToken} from '../src/token-name';
import {liveIntervalMs} from './explorerBudget';

/** Token movements of the newest Arc blocks, read from the chain in one eth_getLogs call that every viewer shares.
 * A call that the node refused comes back as an Error in its own place; a request that failed as a whole rejects. */
export type RpcCall=(calls:{method:string;params:unknown[]}[])=>Promise<unknown[]>;
export type TokenMeta={symbol:string;decimals:number|null};
type Movements={movements:Record<string,TxMovement[]>;from:number;to:number};

export const TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
/** Arc writes a native USDC movement with 18 decimals under this address, and its 6-decimal ERC-20 twin under USDC. */
const NATIVE='0xfffffffffffffffffffffffffffffffffffffffe',USDC='0x3600000000000000000000000000000000000000',TWIN=10n**12n;
const MAX_BLOCKS=120,SMALL_RANGE=10,SMALL_CALLS=5,MAX_NEW_TOKENS=10,RECHECK_MS=7*86400000,TIMEOUT_MS=8000,MAX_BODY=8_000_000;

const hexBlock=(block:number)=>`0x${block.toString(16)}`;
const word=(value:unknown):bigint|null=>typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value)?BigInt(value):null;
const address=(value:unknown):string|null=>typeof value==='string'&&/^0x[0-9a-f]{40}$/i.test(value)?value.toLowerCase():null;
const topicAddress=(value:unknown):string|null=>typeof value==='string'&&/^0x0{24}[0-9a-f]{40}$/i.test(value)?`0x${value.slice(26).toLowerCase()}`:null;

const cleanSymbol=(value:string)=>[...value.replace(/\p{C}/gu,'').trim()].slice(0,24).join('').trim();
/** Characters that draw nothing: controls, joiners and the blank Hangul and Braille signs. */
const BLANK=/[\p{C}\p{Default_Ignorable_Code_Point}\u2800\u3164\u115F\u1160\uFFA0]/gu;

type Transfer={hash:string;index:number;token:string;from:string;to:string;raw:bigint|null;nftId:string|null};
function readTransfer(value:unknown):Transfer|null{
  const log=value&&typeof value==='object'?value as Record<string,unknown>:{},topics=Array.isArray(log.topics)?log.topics:[];
  if(log.removed===true||topics[0]!==TRANSFER||(topics.length!==3&&topics.length!==4))return null;
  const token=address(log.address),from=topicAddress(topics[1]),to=topicAddress(topics[2]),index=Number(log.logIndex);
  if(!token||!from||!to||!Number.isSafeInteger(index)||typeof log.transactionHash!=='string'||!/^0x[0-9a-f]{64}$/i.test(log.transactionHash))return null;
  const nft=topics.length===4?word(topics[3]):null,raw=topics.length===3?word(log.data):null;
  if(nft===null&&raw===null)return null;
  return {hash:log.transactionHash.toLowerCase(),index,token,from,to,raw,nftId:nft===null?null:nft.toString()};
}

/** An answer larger than we are willing to read. */
export class AnswerTooLarge extends Error{constructor(){super('Arc RPC answer is too large.');}}
/** Counts bytes while reading, so an endless answer never fills the memory. */
export async function readLimited(response:Response,limit:number):Promise<string>{
  if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new AnswerTooLarge();}
  const reader=response.body?.getReader(),parts:Uint8Array[]=[];let size=0;if(!reader)return '';
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new AnswerTooLarge();}parts.push(value);}
  return Buffer.concat(parts).toString('utf8');
}

/** How a token stands beside an amount. A contract that gave no answer leaves it without a name or decimals. */
export function tokenFace(token:string,known:TokenMeta|undefined):Pick<TxMovement,'symbol'|'decimals'|'trusted'>{
  if(token===USDC)return {symbol:'USDC',decimals:18,trusted:true};
  const symbol=(known?.symbol||'').replace(BLANK,'').trim();
  return {symbol,decimals:known?.decimals??null,trusted:trustedToken(token,symbol)};
}

/** Groups Transfer logs by transaction, in chain order. USDC always comes out in its 18-decimal form and only once. */
export function shapeMovements(logs:unknown[],meta:Map<string,TokenMeta>):Record<string,TxMovement[]>{
  const rows=logs.flatMap(log=>readTransfer(log)||[]).sort((a,b)=>a.index-b.index),twins=new Map<string,number>(),out:Record<string,TxMovement[]>={};
  const key=(row:Transfer,raw:bigint)=>`${row.hash}${row.from}${row.to}${raw}`;
  for(const row of rows)if(row.token===NATIVE&&row.raw!==null)twins.set(key(row,row.raw),(twins.get(key(row,row.raw))||0)+1);
  for(const row of rows){
    const usdc=row.raw!==null&&(row.token===NATIVE||row.token===USDC);
    let raw=row.raw;
    if(usdc&&row.token===USDC){
      raw=row.raw!*TWIN;const left=twins.get(key(row,raw))||0;
      if(left){twins.set(key(row,raw),left-1);continue;}
    }
    const token=usdc?USDC:row.token;
    (out[row.hash]||=[]).push({from:row.from,to:row.to,token,...tokenFace(token,meta.get(row.token)),raw:raw===null?null:raw.toString(),nftId:row.nftId});
  }
  return out;
}

/** symbol() answers either an ABI string or, in old tokens, 32 plain bytes. */
function readSymbol(value:unknown):string{
  if(typeof value!=='string'||!/^0x([0-9a-f]{2})+$/i.test(value))return '';
  const bytes=Buffer.from(value.slice(2),'hex');
  if(bytes.length===32)return cleanSymbol(bytes.toString('utf8').replace(/\0+$/,''));
  const size=bytes.length>=64?Number(BigInt(`0x${bytes.subarray(32,64).toString('hex')}`)):0;
  return cleanSymbol(bytes.subarray(64,64+Math.min(size,200)).toString('utf8'));
}
const readDecimals=(value:unknown):number|null=>{const number=word(value);return number!==null&&number<=36n?Number(number):null;};
/** The contract answered or has no such function. Any other error may pass, so it is not remembered. */
const refused=(value:unknown)=>value instanceof Error?/revert|invalid opcode/i.test(value.message):true;

let store:Database|null=null;
const flights=new Map<string,{until:number;value:Promise<Movements>}>();
/** A node that says "too many requests" is left alone, whatever blocks are asked. */
const REST_MS=30_000,BUSY=/\b429\b|rate.?limit|limit exceeded|too many|per second capacity/i,resting=new WeakMap<RpcCall,{until:number;error:Error}>();
export function initArcMovements(db:Database):void{
  db.exec('CREATE TABLE IF NOT EXISTS arc_token_meta(address TEXT PRIMARY KEY,symbol TEXT NOT NULL,decimals INTEGER,checked_at INTEGER NOT NULL)');
  store=db;flights.clear();
}

/** Names already asked for; the missing ones, at most ten a call, are read from the node. */
export async function tokenMeta(tokens:string[],rpc:RpcCall):Promise<Map<string,TokenMeta>>{
  const known=new Map<string,TokenMeta>(),missing:string[]=[];
  for(const token of tokens){
    const row=store?.query('SELECT symbol,decimals,checked_at AS checkedAt FROM arc_token_meta WHERE address=?').get(token) as (TokenMeta&{checkedAt:number})|null|undefined;
    if(row)known.set(token,{symbol:row.symbol,decimals:row.decimals});
    // A token without a name may gain one; a named token keeps its row.
    if(!row||(!row.symbol&&row.checkedAt<Date.now()-RECHECK_MS))missing.push(token);
  }
  const asked=missing.slice(0,MAX_NEW_TOKENS);if(!asked.length)return known;
  const ask=async(batch:string[]):Promise<void>=>{
    let answers:unknown[];
    try{answers=await rpc(batch.flatMap(to=>['0x95d89b41','0x313ce567'].map(data=>({method:'eth_call',params:[{to,data},'latest']}))));}
    catch(error){
      // One contract may answer with megabytes. Asked alone it is remembered as unnamed and the others keep their names.
      if(!(error instanceof AnswerTooLarge))throw error;
      if(batch.length===1)answers=['',''];else{for(const token of batch)await ask([token]);return;}
    }
    batch.forEach((token,i)=>{
      const [symbol,decimals]=[answers[i*2],answers[i*2+1]],value={symbol:readSymbol(symbol),decimals:readDecimals(decimals)};
      known.set(token,value);
      if(refused(symbol)&&refused(decimals))store?.query('INSERT OR REPLACE INTO arc_token_meta(address,symbol,decimals,checked_at) VALUES(?,?,?,?)').run(token,value.symbol,value.decimals,Date.now());
    });
  };
  try{await ask(asked);}catch{/* The movements are still true without names; they are asked again with the next blocks. */}
  return known;
}

async function readRange(from:number,to:number,rpc:RpcCall):Promise<Movements>{
  const call=(start:number,end:number)=>({method:'eth_getLogs',params:[{fromBlock:hexBlock(start),toBlock:hexBlock(end),topics:[TRANSFER]}]});
  // The node's own height is asked with the logs: a node that lags would otherwise answer "none" for blocks it has not seen.
  let start=from,[height,logs]=await rpc([{method:'eth_blockNumber',params:[]},call(from,to)]);
  if(height instanceof Error||typeof height!=='string'||!/^0x[0-9a-f]{1,13}$/i.test(height))throw height instanceof Error?height:new Error('Invalid block number.');
  if(Number(height)<from)throw new Error('Arc RPC is behind.');
  to=Math.min(to,Number(height));
  if(!Array.isArray(logs)){
    // Some nodes allow only ten blocks per call. A busy node must not get five more calls.
    if(!(logs instanceof Error)||!/range|block/i.test(logs.message)||BUSY.test(logs.message))throw logs instanceof Error?logs:new Error('Invalid log answer.');
    start=Math.max(from,to-SMALL_RANGE*SMALL_CALLS+1);const calls=[];
    for(let block=start;block<=to;block+=SMALL_RANGE)calls.push(call(block,Math.min(to,block+SMALL_RANGE-1)));
    const parts=await rpc(calls),bad=parts.find(part=>!Array.isArray(part));
    if(bad!==undefined||parts.length!==calls.length)throw bad instanceof Error?bad:new Error('Invalid log answer.');
    logs=parts.flat();
  }
  const rows=logs as unknown[],tokens=[...new Set(rows.flatMap(log=>readTransfer(log)?.token||[]))].filter(token=>token!==NATIVE&&token!==USDC);
  return {movements:shapeMovements(rows,await tokenMeta(tokens,rpc)),from:start,to};
}

/** Movements of every transaction in the range, at most the newest 120 blocks. The answer names the range it really covers. */
export function arcMovements(from:number,to:number,rpc:RpcCall=arcRpc):Promise<Movements>{
  const start=Math.max(0,from,to-MAX_BLOCKS+1),key=`${start}:${to}`,now=Date.now(),old=flights.get(key);
  if(old&&old.until>now)return old.value;
  const rest=resting.get(rpc);if(rest&&rest.until>now)return Promise.reject(rest.error);
  for(const [name,flight] of flights)if(flight.until<=now)flights.delete(name);
  const flight={until:Infinity,value:readRange(start,to,rpc)};flights.set(key,flight);
  flight.value.then(()=>{flight.until=Date.now()+liveIntervalMs();},(error:unknown)=>{flight.until=Date.now()+liveIntervalMs();if(error instanceof Error&&BUSY.test(error.message))resting.set(rpc,{until:Date.now()+REST_MS,error});});
  return flight.value;
}

export const FREE_ARC_RPC='https://rpc.mainnet.arc.io';
const nodeAt=(url:()=>string):RpcCall=>async calls=>{
  const response=await fetch(url(),{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(TIMEOUT_MS),
    body:JSON.stringify(calls.map((call,id)=>({jsonrpc:'2.0',id,...call})))});
  const body=await readLimited(response,MAX_BODY);
  let parsed:unknown;try{parsed=JSON.parse(body);}catch{throw new Error(`Arc RPC answered ${response.status}.`);}
  if(response.status===429)throw new Error('Arc RPC answered 429.');
  // A node may answer a refused batch with a single error object.
  const rows=(Array.isArray(parsed)?parsed:[parsed]) as {id?:unknown;result?:unknown;error?:{message?:unknown}}[];
  if(!Array.isArray(parsed)&&calls.length>1)throw new Error('Arc RPC refused the request.');
  return calls.map((_,id)=>{const row=rows.length===1&&calls.length===1?rows[0]:rows.find(item=>item?.id===id);return row&&'result' in row?row.result:new Error(String(row?.error?.message||'No answer.').slice(0,200));});
};
export const arcRpc=nodeAt(()=>process.env.ARC_MAINNET_RPC_URL||FREE_ARC_RPC);
/** Always the free public node, for steady reading that must never use up a paid plan. */
export const freeArcRpc=nodeAt(()=>FREE_ARC_RPC);
