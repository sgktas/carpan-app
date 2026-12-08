import {test,expect,beforeEach} from 'bun:test';
import {alchemyArcTransferItems,alchemyArcBridgeLogs,resetAlchemyFeedCache} from './alchemyFeeds';
import {normalizeExplorerPayload} from './chainExplorer';
import {ARC_BRIDGES} from '../src/arc-bridges';
import type {AlchemyFetch} from './alchemy';

const env={ALCHEMY_API_KEY:'test_key_1234567890abcd'},USDC='0x3600000000000000000000000000000000000000';
const h=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const transfer=(n:number,extra:Record<string,unknown>={})=>({blockNum:'0x'+(100+n).toString(16),uniqueId:`${h(n)}:log:${n}`,hash:h(n),from:'0x'+'11'.repeat(20),to:'0x'+'22'.repeat(20),asset:'USDC',rawContract:{value:'0xf4240',address:USDC,decimal:'0x6'},metadata:{blockTimestamp:'2026-12-08T10:00:00.000Z'},...extra});
type Call={method:string;params:unknown[]};
function fake(handler:(call:Call)=>unknown){const calls:Call[]=[];const fetcher:AlchemyFetch=async(_url,init)=>{const body=JSON.parse(init.body);const list:({id:number}&Call)[]=Array.isArray(body)?body:[body];const out=list.map(c=>{calls.push({method:c.method,params:c.params});return {jsonrpc:'2.0',id:c.id,result:handler(c)};});return {ok:true,status:200,text:async()=>JSON.stringify(Array.isArray(body)?out:out[0])};};return {fetcher,calls};}
beforeEach(()=>resetAlchemyFeedCache());

test('Arc transfers are shaped like explorer token-transfer items and normalize to the same rows',async()=>{
 const {fetcher,calls}=fake(()=>({transfers:[transfer(1),transfer(2,{hash:'bad'})]}));
 const items=await alchemyArcTransferItems({token:USDC},env,fetcher);
 expect(items).toHaveLength(1);
 const filter=calls[0].params[0] as Record<string,unknown>;expect(filter.contractAddresses).toEqual([USDC]);expect(filter.order).toBe('desc');
 const [row]=normalizeExplorerPayload({items},'5042',{kind:'transfers'}).items;
 expect(row.hash).toBe(h(1));expect(row.raw).toBe('1000000');expect(row.decimals).toBe(6);expect(row.symbol).toBe('USDC');expect(row.block).toBe(101);expect(row.from).toBe('0x'+'11'.repeat(20));expect(row.timestamp).toBe('2026-12-08T10:00:00.000Z');
});

test('without a key nothing is requested',async()=>{
 const {fetcher,calls}=fake(()=>({transfers:[]}));
 await expect(alchemyArcTransferItems({},{},fetcher)).rejects.toThrow('not configured');
 await expect(alchemyArcBridgeLogs({},fetcher)).rejects.toThrow('not configured');expect(calls).toHaveLength(0);
});

const log=(address:string,i:number)=>({address,topics:['0x'+'aa'.repeat(32)],data:'0x01',logIndex:'0x'+i.toString(16)});
test('bridge backup reads burns and mints, decodes only the reviewed CCTP emitters, and caches final receipts',async()=>{
 let now=1000;
 const {fetcher,calls}=fake(c=>{
  if(c.method==='alchemy_getAssetTransfers'){const f=c.params[0] as Record<string,unknown>;return {transfers:f.toAddress?[transfer(1)]:[transfer(2),transfer(3)]};}
  const hash=(c.params as string[])[0];
  if(hash===h(3))return {status:'0x0',blockNumber:'0x67',logs:[]};
  return {status:'0x1',blockNumber:hash===h(1)?'0x65':'0x66',logs:[log(ARC_BRIDGES[0].address,1),log(ARC_BRIDGES[1].address,2),log('0x'+'99'.repeat(20),3)]};
 });
 const first=await alchemyArcBridgeLogs(env,fetcher,()=>now);
 expect(first.messenger).toHaveLength(2);expect(first.transmitter).toHaveLength(2);
 expect(first.messenger[0].timestamp).toBe('2026-12-08T10:00:00.000Z');expect(first.messenger.every(r=>r.address===ARC_BRIDGES[0].address)).toBe(true);
 const burnFilter=(calls.find(c=>c.method==='alchemy_getAssetTransfers'&&(c.params[0] as Record<string,unknown>).toAddress)!.params[0]) as Record<string,unknown>;
 expect(burnFilter.toAddress).toBe('0x0000000000000000000000000000000000000000');expect(burnFilter.contractAddresses).toEqual([USDC]);
 const receiptCalls=()=>calls.filter(c=>c.method==='eth_getTransactionReceipt').length;
 expect(receiptCalls()).toBe(3);
 await alchemyArcBridgeLogs(env,fetcher,()=>now);expect(receiptCalls()).toBe(3);
 now+=61000;await alchemyArcBridgeLogs(env,fetcher,()=>now);
 // Final receipts are reused; only the failed one is asked for again.
 expect(receiptCalls()).toBe(4);
});
