import {test,expect} from 'bun:test';
import {liveSnapshot,ExplorerError} from './chainExplorer';
import {requestIntervalMs,liveIntervalMs,discoveryPolicy} from './explorerBudget';
import type {ExplorerResult,ExplorerQuery} from '../src/chain-explorer';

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
 transactions:[{hash:'0x'+'1'.repeat(64),block_number:99,timestamp:'2026-11-11T10:00:04.000Z',from:{hash:'0x'+'a'.repeat(40)},to:{hash:'0x'+'b'.repeat(40)},value:'5',method:'0xa9059cbb',status:'ok'}]};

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
