import {afterEach,beforeEach,expect,setSystemTime,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {blockAround} from './arcBlocks';
import {initArcMovements,type RpcCall} from './arcMovements';

const TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',USDC='0x3600000000000000000000000000000000000000';
const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),TX='0x'+'1'.repeat(64);
const word=(value:bigint|string)=>'0x'+BigInt(value).toString(16).padStart(64,'0'),hex=(value:number)=>'0x'+value.toString(16);
type Node={head:number;logs?:unknown;broken?:number[];down?:boolean};
/** A small stand-in for the Arc node; every block has as many transactions as its number modulo four. */
function node(state:Node){
  const asked:{method:string;params:unknown[]}[][]=[];
  const rpc:RpcCall=async calls=>{
    asked.push(calls);if(state.down)throw new Error('Arc RPC answered 503.');
    return calls.map(({method,params})=>{
      if(method==='eth_blockNumber')return hex(state.head);
      if(method==='eth_getLogs')return state.logs??[{address:USDC,topics:[TRANSFER,word(A),word(B)],data:word(5n),transactionHash:TX,logIndex:'0x1',blockNumber:'0x64'}];
      const number=Number(params[0]);
      if(state.broken?.includes(number))return new Error('No answer.');
      return number>state.head?null:{number:hex(number),timestamp:hex(1_790_000_000+number),gasUsed:hex(300_000),gasLimit:hex(30_000_000),transactions:Array.from({length:number%4},()=>TX)};
    });
  };
  return {rpc,asked,blocks:()=>asked.flat().filter(call=>call.method==='eth_getBlockByNumber').map(call=>Number(call.params[0]))};
}
beforeEach(()=>{initArcMovements(new Database(':memory:'));});
afterEach(()=>{setSystemTime();});

test('six blocks on each side come newest first with their size and fill',async()=>{
  const {rpc}=node({head:5000}),{head,blocks}=await blockAround(100,rpc);
  expect(head).toBe(5000);
  expect(blocks.map(block=>block.number)).toEqual([106,105,104,103,102,101,100,99,98,97,96,95,94]);
  expect(blocks.find(block=>block.number===99)).toEqual({number:99,timestamp:new Date((1_790_000_000+99)*1000).toISOString(),count:3,gasPercent:1});
});

test('the ends of the chain have fewer neighbours',async()=>{
  const start=node({head:5000});
  expect((await blockAround(0,start.rpc)).blocks.map(block=>block.number)).toEqual([6,5,4,3,2,1,0]);
  expect(Math.min(...start.blocks())).toBe(0);
  expect((await blockAround(200,node({head:201}).rpc)).blocks[0].number).toBe(201);
});

test('the movements of the block itself come along; unread ones are not called none',async()=>{
  expect((await blockAround(300,node({head:5000}).rpc)).movements).toEqual({[TX]:[{from:A,to:B,token:USDC,symbol:'USDC',decimals:18,raw:'5000000000000',nftId:null,trusted:true}]});
  expect((await blockAround(301,node({head:5000,logs:[]}).rpc)).movements).toEqual({});
  const refused=await blockAround(302,node({head:5000,logs:new Error('busy')}).rpc);
  expect(refused.movements).toBeNull();expect(refused.blocks).toHaveLength(13);
});

test('a silent node is an error, not an empty chain',async()=>{
  await expect(blockAround(400,node({head:5000,down:true}).rpc)).rejects.toThrow();
  await expect(blockAround(401,node({head:5000,broken:Array.from({length:13},(_,i)=>395+i)}).rpc)).rejects.toThrow();
  expect((await blockAround(402,node({head:5000,broken:[403]}).rpc)).blocks.map(block=>block.number)).not.toContain(403);
});

test('readers share one answer; an unfinished one is asked again soon',async()=>{
  setSystemTime(new Date('2026-12-23T10:00:00Z'));
  const done=node({head:5000});
  await Promise.all([blockAround(500,done.rpc),blockAround(500,done.rpc)]);const first=done.asked.length;
  setSystemTime(new Date('2026-12-23T10:05:00Z'));await blockAround(500,done.rpc);expect(done.asked.length).toBe(first);
  const tip=node({head:602});
  await blockAround(600,tip.rpc);const before=tip.asked.length;
  setSystemTime(new Date('2026-12-23T10:05:06Z'));await blockAround(600,tip.rpc);expect(tip.asked.length).toBeGreaterThan(before);
  const failing=node({head:5000,down:true});
  await blockAround(700,failing.rpc).catch(()=>{});
  expect((await blockAround(700,node({head:5000}).rpc)).blocks).toHaveLength(13);
});
