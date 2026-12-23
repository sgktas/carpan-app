import {test,expect} from 'bun:test';
import {Database} from 'bun:sqlite';
import {liveSnapshot as realSnapshot,ExplorerError} from './chainExplorer';
import {initMethodNames} from './arcMethodNames';
import {initExplorerBudget,requestIntervalMs,liveIntervalMs,discoveryPolicy} from './explorerBudget';
import type {ExplorerResult,ExplorerQuery} from '../src/chain-explorer';

type Parameters4=Parameters<typeof realSnapshot>;
/** The real one reads the chain; tests never leave this computer. */
const noMovements:Parameters4[3]=async(from,to)=>({movements:{},from,to});
const liveSnapshot=(chain:string,load:Parameters4[1],backup?:Parameters4[2],read:Parameters4[3]=noMovements)=>realSnapshot(chain,load,backup??(async()=>{throw Error('off');}),read);
const network={id:'5042',name:'Arc Mainnet',explorer:'https://explorer.arc.io',isTestnet:false,nativeSymbol:'USDC',nativeDecimals:18};
const row=(id:string,block:number)=>({id,title:id,address:null,from:null,to:null,hash:null,token:null,symbol:'',raw:null,decimals:null,nftId:null,block,timestamp:null,status:null,data:{}});
function result(kind:ExplorerQuery['kind'],fetchedAt:string,items=[row(`${kind}-1`,10)],detail:Record<string,unknown>|null=null):ExplorerResult{
 return {network,kind,items,detail,nextCursor:null,fetchedAt,source:'Blockscout PRO · Arc Mainnet'};
}

test('request pacing defaults to the free-tier gap and never exceeds the Pro rate limit',()=>{
 expect(requestIntervalMs(undefined)).toBe(400);
 expect(requestIntervalMs('50')).toBe(50);
 expect(requestIntervalMs('1')).toBe(34);
 expect(requestIntervalMs('abc')).toBe(400);
});

test('live freshness is clamped so one snapshot serves every viewer',()=>{
 expect(liveIntervalMs(undefined)).toBe(5000);
 expect(liveIntervalMs('500')).toBe(2000);
 expect(liveIntervalMs('900000')).toBe(60000);
 expect(discoveryPolicy().liveMs).toBeGreaterThanOrEqual(2000);
});

test('live snapshot requests blocks, transactions and stats with the live TTL and reports the oldest data time',async()=>{
 const calls:{kind:string;background:boolean;ttl?:number}[]=[];
 const snapshot=await liveSnapshot('5042',async(_chain,q,background=false,ttl)=>{
  calls.push({kind:q.kind,background,ttl});
  if(q.kind==='stats')return result('stats','2026-11-11T10:00:01Z',[],{transactions_today:'42'});
  return result(q.kind,q.kind==='blocks'?'2026-11-11T10:00:00Z':'2026-11-11T10:00:02Z');
 });
 expect(calls.map(c=>c.kind).sort()).toEqual(['blocks','stats','transactions']);
 expect(calls.every(c=>c.background===false&&c.ttl===snapshot.liveMs)).toBe(true);
 expect(snapshot.blocks).toHaveLength(1);expect(snapshot.transactions).toHaveLength(1);
 expect(snapshot.stats).toEqual({transactions_today:'42'});
 expect(snapshot.fetchedAt).toBe('2026-11-11T10:00:00.000Z');
 expect(snapshot.failed).toEqual([]);
});

test('one failed section is reported without discarding the others',async()=>{
 const snapshot=await liveSnapshot('5042',async(_chain,q)=>{
  if(q.kind==='stats')throw new ExplorerError('Veri kaynağı şu anda yanıt vermiyor (HTTP 503).');
  return result(q.kind,'2026-11-11T10:00:00Z');
 });
 expect(snapshot.stats).toBeNull();
 expect(snapshot.failed).toEqual([{section:'stats',error:'Veri kaynağı şu anda yanıt vermiyor (HTTP 503).'}]);
 expect(snapshot.transactions).toHaveLength(1);
});

test('rows are capped and a complete failure keeps the provider error',async()=>{
 const many=Array.from({length:80},(_,i)=>row(`tx-${i}`,i));
 const capped=await liveSnapshot('5042',async(_chain,q)=>result(q.kind,'2026-11-11T10:00:00Z',many));
 expect(capped.blocks).toHaveLength(20);expect(capped.transactions).toHaveLength(50);
 const offline=async()=>{throw new Error('off');};
 await expect(liveSnapshot('5042',async()=>{throw new ExplorerError('Desteklenmeyen ağ.',400);},offline)).rejects.toThrow('Desteklenmeyen ağ.');
});

const backupData={fetchedAt:'2026-11-11T10:00:05.000Z',
 blocks:[{height:99,timestamp:'2026-11-11T10:00:04.000Z',miner:{hash:null},transactions_count:1}],
 transactions:[{hash:'0x'+'1'.repeat(64),block_number:99,timestamp:'2026-11-11T10:00:04.000Z',from:{hash:'0x'+'a'.repeat(40)},to:{hash:'0x'+'b'.repeat(40)},value:'5',method:'0xa9059cbb',status:null}]};

test('Arc blocks and transactions fall back to the chain backup when the explorer fails',async()=>{
 const snapshot=await liveSnapshot('5042',async(_chain,q)=>{
  if(q.kind==='stats')return result('stats','2026-11-11T10:00:01Z',[],{transactions_today:'42'});
  throw new ExplorerError('Veri kaynağı şu anda yanıt vermiyor (HTTP 503).');
 },async()=>backupData);
 expect(snapshot.blocks[0].block).toBe(99);
 expect(snapshot.transactions[0].hash).toBe('0x'+'1'.repeat(64));
 expect(snapshot.transactions[0].from).toBe('0x'+'a'.repeat(40));
 expect(snapshot.stats).toEqual({transactions_today:'42'});
 expect(snapshot.failed).toEqual([]);
 expect(snapshot.source).toContain('Alchemy RPC (yedek)');
});

test('the backup is not used when the explorer works, or on other networks',async()=>{
 let used=0;const spy=async()=>{used++;return backupData;};
 const healthy=await liveSnapshot('5042',async(_c,q)=>result(q.kind,'2026-11-11T10:00:00Z'),spy);
 expect(used).toBe(0);expect(healthy.source).not.toContain('Alchemy');
 await expect(liveSnapshot('8453',async()=>{throw new ExplorerError('down');},spy)).rejects.toThrow('down');
 expect(used).toBe(0);
});

test('a failing backup keeps the original section errors',async()=>{
 const snapshot=await liveSnapshot('5042',async(_c,q)=>{if(q.kind==='blocks')throw new ExplorerError('blok yok');return result(q.kind,'2026-11-11T10:00:00Z');},async()=>{throw new Error('alchemy down');});
 expect(snapshot.failed).toEqual([{section:'blocks',error:'blok yok'}]);
 expect(snapshot.blocks).toEqual([]);
});

test('stored Arc blocks and transactions are replaced by the live chain backup when it works',async()=>{
 const stored=(kind:ExplorerQuery['kind'])=>({...result(kind,'2026-11-11T09:00:00Z'),source:'Blockscout PRO · kayıtlı veri (kaynak hatası) · Arc Mainnet',cached:true});
 const snapshot=await liveSnapshot('5042',async(_c,q)=>q.kind==='stats'?result('stats','2026-11-11T10:00:01Z',[],{transactions_today:'1'}):stored(q.kind),async()=>backupData);
 expect(snapshot.blocks[0].block).toBe(99);expect(snapshot.source).toContain('Alchemy RPC (yedek)');
 const kept=await liveSnapshot('5042',async(_c,q)=>stored(q.kind),async()=>{throw new Error('off');});
 expect(kept.blocks[0].id).toBe('blocks-1');expect(kept.source).toContain('kayıtlı veri');
});

const HASH='0x'+'7'.repeat(64),movement={from:'0x'+'a'.repeat(40),to:'0x'+'b'.repeat(40),token:'0x'+'c'.repeat(40),symbol:'LINK',decimals:18,raw:'1',nftId:null,trusted:true};
const at=(blocks:number[],txs:number[],data:Record<string,unknown>={})=>async(_c:string,q:ExplorerQuery)=>result(q.kind,'2026-11-11T10:00:00Z',(q.kind==='blocks'?blocks:q.kind==='transactions'?txs:[]).map(n=>({...row(`${q.kind}-${n}`,n),hash:HASH,data})));

test('movements cover every block between the oldest and newest row',async()=>{
 const asked:number[][]=[];
 const snapshot=await liveSnapshot('5042',at([110,109],[111,104]),undefined,async(from,to)=>{asked.push([from,to]);return {movements:{[HASH]:[movement]},from,to};});
 expect(asked).toEqual([[104,111]]);
 expect(snapshot.movements).toEqual({[HASH]:[movement]});expect(snapshot.movementBlocks).toEqual({from:104,to:111});
});

test('a silent chain node never holds the live list; the last good movements stay with their own range',async()=>{
 const started=performance.now();
 let finish:(value:{movements:Record<string,typeof movement[]>;from:number;to:number})=>void=()=>{};
 const late=await liveSnapshot('5042',at([210],[210]),undefined,()=>new Promise(resolve=>{finish=resolve;}));
 expect(performance.now()-started).toBeLessThan(2000);
 expect(late.blocks).toHaveLength(1);expect(late.transactions).toHaveLength(1);expect(late.failed).toEqual([]);
 expect(late.movementBlocks).toEqual({from:104,to:111});
 finish({movements:{},from:210,to:210});await Bun.sleep(0);
 const next=await liveSnapshot('5042',at([220],[220]),undefined,async()=>{throw Error('down');});
 expect(next.movementBlocks).toEqual({from:210,to:210});expect(next.movements).toEqual({});
});

test('other networks never reach the Arc node',async()=>{
 let used=0;const snapshot=await liveSnapshot('8453',at([1],[1]),undefined,async(from,to)=>{used++;return {movements:{},from,to};});
 expect(used).toBe(0);expect(snapshot.movements).toEqual({});expect(snapshot.movementBlocks).toBeNull();expect(snapshot.methods).toEqual({});
});

test('an unknown method code is asked in the background, once, and only with a healthy budget',async()=>{
 const db=new Database(':memory:');initMethodNames(db);
 const asked:string[]=[];let answer:(value:ExplorerResult)=>void=()=>{};
 const load=async(c:string,q:ExplorerQuery):Promise<ExplorerResult>=>{
  if(q.kind==='tx'){asked.push(q.hash!);return new Promise(resolve=>{answer=resolve;});}
  return at([10],[10],{method:'0x2f139e4f'})(c,q);
 };
 expect((await liveSnapshot('5042',load)).methods).toEqual({});
 expect(asked).toEqual([]); // no budget yet: the mode is not normal
 initExplorerBudget(db);
 expect((await liveSnapshot('5042',load)).methods).toEqual({}); // does not wait
 await liveSnapshot('5042',load);
 expect(asked).toEqual([HASH]);
 answer(result('tx','2026-11-11T10:00:00Z',[],{method:'0x2f139e4f',decoded_input:{method_call:'execute_route(address a, bytes b)'}}));await Bun.sleep(1);
 expect((await liveSnapshot('5042',load)).methods).toEqual({'0x2f139e4f':'execute_route'});
});

test('the live answer carries the method code of a call, not the whole code of a new contract',async()=>{
 const sent={...row('t',10),data:{raw_input:'0x60806040'+'ab'.repeat(24_000),decoded_input:{parameters:['x'.repeat(50_000)]},method:null,fee:{value:'1'}}};
 const snapshot=await liveSnapshot('5042',async(_chain,q)=>result(q.kind,'2026-11-11T10:00:00Z',[q.kind==='transactions'?sent:row('b',10)]));
 expect(snapshot.transactions[0].data).toEqual({raw_input:'0x60806040',method:null,fee:{value:'1'}});
 expect(sent.data.raw_input).toHaveLength(48_010);
});
