import type {Database} from 'bun:sqlite';
import {statfsSync} from 'node:fs';
import path from 'node:path';
import type {TxMovement} from '../src/chain-explorer';
import {initMethodNames} from './arcMethodNames';
import {AnswerTooLarge,TRANSFER,shapeMovements,type RpcCall} from './arcMovements';
import {openRecord,recordPath,type RecordBlock,type RecordStore,type RecordTx} from './arcRecord';
import {safeError} from './safeLog';

/** Follows the indexer and keeps every transaction of the last 24 hours. The indexer hands over the block it has read anyway; one more call reads the results.
 * It runs beside the indexer: `offer` returns at once, never throws, and nothing here can hold a block of the main index. */
export type OfferedBlock={number:bigint;hash:string;timestamp:bigint;transactions:readonly {hash:string;from:string;to:string|null;input:string;value:bigint;gas:bigint;nonce:number}[]};
type Waiting={number:number;hash:string;at:number;txs:{hash:string;from:string;to:string|null;input:string;value:string;gas:string;nonce:number}[]};
type Options={store:RecordStore;rpc:RpcCall;readBlock(number:number):Promise<OfferedBlock>;methods():Record<string,string>;/** Free part of the disk, 0 to 1. */free():number;
  clock?:()=>number;sleep?:(ms:number)=>Promise<unknown>;timeoutMs?:number;log?:(text:string)=>void};

/** About half an hour of blocks. Farther behind, the record goes on from the present and says that it starts there. */
const MOST_BEHIND=3600,OLDEST_MS=3_600_000,GIVE_UP_MS=600_000,FIRST_WAIT=500,LONGEST_WAIT=30_000,PACE_MS=200,MINUTE=60_000,LEAST_FREE=0.15,RETRY_FILE_MS=300_000;
const amount=(value:unknown)=>{if(typeof value!=='string'||!/^0x[0-9a-f]{1,64}$/i.test(value))throw new Unusable('amount');return BigInt(value).toString();};
/** The node answered, but not with the receipts of this block. */
class Unusable extends Error{}

function trimmed(block:OfferedBlock):Waiting{
  // Only the first bytes of the input are kept, so a long queue stays small.
  return {number:Number(block.number),hash:block.hash.toLowerCase(),at:Number(block.timestamp),txs:block.transactions.map(tx=>({hash:tx.hash.toLowerCase(),from:tx.from.toLowerCase(),to:tx.to?.toLowerCase()||null,input:tx.input.slice(0,10).toLowerCase(),value:tx.value.toString(),gas:tx.gas.toString(),nonce:Number(tx.nonce)}))};
}
type Receipt={transactionHash?:unknown;blockHash?:unknown;status?:unknown;gasUsed?:unknown;effectiveGasPrice?:unknown;contractAddress?:unknown;logs?:unknown};
/** Stands for a receipt that fits in no answer: the transaction is kept, its result is not known. */
const UNREAD:Receipt={};
/** Only what the record needs, so the receipts of one large block do not pile up in memory. */
const slim=(given:unknown):Receipt=>{
  const {transactionHash,blockHash,status,gasUsed,effectiveGasPrice,contractAddress,logs}=(given||{}) as Receipt;if(!Array.isArray(logs))throw new Unusable('receipt');
  return {transactionHash,blockHash,status,gasUsed,effectiveGasPrice,contractAddress,logs:logs.filter(log=>String(log?.topics?.[0]).toLowerCase()===TRANSFER).map(({address,topics,data,logIndex,removed})=>({address,topics,data,logIndex,removed,transactionHash}))};
};
function joined(block:Waiting,answer:unknown):RecordBlock{
  if(answer instanceof Error)throw answer;
  if(!Array.isArray(answer)||answer.length!==block.txs.length)throw new Unusable('receipts');
  const rows=answer as Receipt[];
  const same=(value:unknown,wanted:string)=>typeof value==='string'&&value.toLowerCase()===wanted;
  rows.forEach((row,i)=>{if(row===UNREAD)return;if(!row||!same(row.transactionHash,block.txs[i].hash)||!same(row.blockHash,block.hash)||(row.status!=='0x1'&&row.status!=='0x0')||!Array.isArray(row.logs))throw new Unusable('receipt');});
  const moved:Record<string,TxMovement[]>=shapeMovements(rows.flatMap(row=>(row.logs||[]) as unknown[]),new Map());
  return {number:block.number,at:block.at,txs:block.txs.map((tx,i):RecordTx=>{
    const row=rows[i];if(row===UNREAD)return {hash:tx.hash,from:tx.from,to:tx.to,created:null,ok:null,selector:tx.to&&/^0x[0-9a-f]{8}$/.test(tx.input)?tx.input:null,value:tx.value,gasUsed:null,gasLimit:tx.gas,gasPrice:null,nonce:tx.nonce,movements:null};
    const ok=row.status==='0x1',made=ok&&!tx.to&&typeof row.contractAddress==='string'&&/^0x[0-9a-f]{40}$/i.test(row.contractAddress)?row.contractAddress.toLowerCase():null;
    // Without a target the input is the code of a new contract, not a call.
    return {hash:tx.hash,from:tx.from,to:tx.to,created:made,ok,selector:tx.to&&/^0x[0-9a-f]{8}$/.test(tx.input)?tx.input:null,value:tx.value,gasUsed:amount(row.gasUsed),gasLimit:tx.gas,gasPrice:amount(row.effectiveGasPrice),nonce:tx.nonce,movements:moved[tx.hash]||[]};
  })};
}

export function createRecorder({store,rpc,readBlock,methods,free,clock=Date.now,sleep=ms=>new Promise(done=>setTimeout(done,ms)),timeoutMs=20_000,log=text=>console.error(text)}:Options){
  const queue=new Map<number,Waiting>();let running:Promise<void>|null=null,cursor:number|null=null,checked=-Infinity,tidied=clock(),full=false,said=-Infinity;
  const say=(text:string,error?:unknown)=>{if(clock()-said<MINUTE&&error)return;said=clock();log(`[Arc record] ${text}${error===undefined?'':`: ${safeError(error)}`}`);};
  const inTime=<T>(work:Promise<T>):Promise<T>=>{let timer:ReturnType<typeof setTimeout>;return Promise.race([work,new Promise<never>((_,fail)=>{timer=setTimeout(()=>fail(new Error('No answer in time.')),timeoutMs);})]).finally(()=>clearTimeout(timer));};
  /** Once a minute: room on the disk, names learnt meanwhile, and taking away what is older than a day. */
  const upkeep=()=>{
    if(clock()-checked<MINUTE)return;checked=clock();
    const room=free();if((room<LEAST_FREE)!==full){full=!full;say(full?'Stopped: the disk is nearly full.':'Going on: the disk has room again.');}
    store.learn(methods());if(clock()-tidied>3_600_000){tidied=clock();store.tidy();}
  };
  const next=():number|null=>{
    const [first]=queue.keys();if(first===undefined)return null;
    const newest=Math.max(...[...queue.keys()].slice(-1));
    if(cursor===null||newest-cursor>MOST_BEHIND){
      // A long queue is dropped as a whole; the newest block opens a new run.
      const start=cursor===null&&newest-first<=MOST_BEHIND?first:newest;for(const number of queue.keys())if(number<start)queue.delete(number);return start;
    }
    return cursor+1;
  };
  const run=async()=>{
    cursor??=store.newest()?.number??null;
    for(let number=next();number!==null;number=next()){
      const started=clock(),read:Receipt[]=[];let wait=FIRST_WAIT,done=false,large=false;
      const ask=async(method:string,param:string)=>(await inTime(rpc([{method,params:[param]}])))[0];
      /** Anyone can pay for a block whose receipts do not fit in one answer. Those are read one by one, going on where a refusal stopped. */
      const receiptsOf=async(block:Waiting):Promise<unknown>=>{
        if(!block.txs.length)return [];
        if(!large)try{return await ask('eth_getBlockReceipts',`0x${block.number.toString(16)}`);}catch(error){if(!(error instanceof AnswerTooLarge))throw error;large=true;}
        const from=clock();
        while(read.length<block.txs.length){
          if(clock()-from>GIVE_UP_MS)throw new Unusable('time');
          let one:unknown;try{one=await ask('eth_getTransactionReceipt',block.txs[read.length].hash);}catch(error){if(!(error instanceof AnswerTooLarge))throw error;read.push(UNREAD);continue;}
          if(one instanceof Error)throw one;read.push(slim(one));wait=FIRST_WAIT;
        }
        return read;
      };
      while(!done){
        try{
          upkeep();if(full){queue.clear();cursor=null;return;}
          const block=queue.get(number)||trimmed(await inTime(readBlock(number)));
          store.add(joined(block,await receiptsOf(block)),methods());store.prune();done=true;
        }catch(error){
          say(`Block ${number} is tried again`,error);if(error instanceof Unusable)read.length=0;
          // A node that is down is waited for; an answer that stays wrong is not. The missing block ends the run.
          if(error instanceof Unusable&&clock()-started>GIVE_UP_MS){said=-Infinity;say(`Block ${number} could not be read and is left out.`);done=true;}
          else{await sleep(wait);wait=Math.min(LONGEST_WAIT,wait*2);const newest=[...queue.keys()].at(-1);if(newest!==undefined&&newest-number>MOST_BEHIND){cursor=number-1;break;}}
        }
      }
      if(done){queue.delete(number);cursor=number;}
      // Catching up leaves the node room for the main index and the readers.
      if(queue.size>1)await sleep(PACE_MS);
    }
  };
  const start=()=>{running??=run().catch(error=>{say('Stopped until the next block',error);}).finally(()=>{running=null;});};
  return {
    offer(block:OfferedBlock):void{
      try{
        const own=trimmed(block);if(!Number.isSafeInteger(own.number)||!Number.isFinite(own.at)||clock()-own.at*1000>OLDEST_MS||queue.has(own.number)||(cursor!==null&&own.number<=cursor))return;
        queue.set(own.number,own);start();
      }catch(error){say('A block could not be taken',error);}
    },
    /** Resolves when nothing waits; for tests. */
    async idle(){while(running)await running;},
  };
}
export type Recorder=ReturnType<typeof createRecorder>;

/** Opens the record beside the main database and gives the indexer its hand-over. Without a usable file the indexer works as before, and the file is tried again. */
export function startRecorder(database:Database,rpc:RpcCall,readBlock:(number:number)=>Promise<OfferedBlock>,file=recordPath(database.filename)):(block:OfferedBlock)=>void{
  let recorder:Recorder|null=null,tried=-Infinity,names:Record<string,string>={},read=-Infinity;
  const methods=()=>{
    if(Date.now()-read>30_000){read=Date.now();names=Object.fromEntries((database.query('SELECT selector,name FROM arc_method_names WHERE name IS NOT NULL').all() as {selector:string;name:string}[]).map(row=>[row.selector,row.name]));}
    return names;
  };
  const free=()=>{const disk=statfsSync(path.dirname(file));return disk.bavail/disk.blocks;};
  return block=>{
    if(!recorder&&Date.now()-tried>RETRY_FILE_MS){tried=Date.now();try{initMethodNames(database);recorder=createRecorder({store:openRecord(file),rpc,readBlock,methods,free});}catch(error){console.error('[Arc record] The file could not be opened:',safeError(error));}}
    recorder?.offer(block);
  };
}
