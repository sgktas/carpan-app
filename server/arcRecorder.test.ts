import {afterAll,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {padHex} from 'viem';
import {AnswerTooLarge,type RpcCall} from './arcMovements';
import {openRecord,openRecordReader,type RecordStore} from './arcRecord';
import {createRecorder,startRecorder,type OfferedBlock} from './arcRecorder';
import {EMPTY_FILTER,type Filter} from '../src/tx-filter';

const folder=mkdtempSync(join(tmpdir(),'carpan-recorder-')),closing:{close():void}[]=[];let files=0;
afterAll(()=>{for(const item of closing)item.close();rmSync(folder,{recursive:true,force:true});});
const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),NATIVE='0xfffffffffffffffffffffffffffffffffffffffe',NOW=1_798_000_000_000;
const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const block=(number:number,count=1,at=NOW/1000):OfferedBlock=>({number:BigInt(number),hash:hash(number+7e9),timestamp:BigInt(at),transactions:Array.from({length:count},(_,i)=>({hash:hash(number*100+i),from:A,to:B,input:'0x12345678'+'00'.repeat(90),value:5n,gas:90000n,nonce:3}))});
const receipt=(tx:OfferedBlock['transactions'][number],i:number,own:OfferedBlock)=>({transactionHash:tx.hash,blockHash:own.hash,transactionIndex:`0x${i.toString(16)}`,status:'0x1',gasUsed:'0x5208',effectiveGasPrice:'0x4a817c800',contractAddress:null,
  logs:[{address:NATIVE,logIndex:`0x${i.toString(16)}`,transactionHash:tx.hash,data:padHex('0xde0b6b3a7640000',{size:32}),topics:['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',padHex(A as `0x${string}`,{size:32}),padHex(B as `0x${string}`,{size:32})]}]});
const receiptsOf=(own:OfferedBlock)=>own.transactions.map((tx,i)=>receipt(tx,i,own));

type Setup={/** One receipt, asked by its own hash. */single?:(hash:string,attempt:number)=>unknown;answer?:(number:number,attempt:number)=>unknown;store?:RecordStore;free?:()=>number;readBlock?:(number:number)=>Promise<OfferedBlock>};
function setup({single,answer,store,free,readBlock}:Setup={}){
  const path=join(folder,`r${files++}.sqlite`),own=store||openRecord(path),reader=openRecordReader(path),chain=new Map<number,OfferedBlock>(),asked:number[]=[],errors:string[]=[],slept:number[]=[];let now=NOW;
  if(!store)closing.push(own);if(reader)closing.push(reader);
  const singles:string[]=[],rpc:RpcCall=async calls=>{
    if(single&&calls[0].method==='eth_getTransactionReceipt'){expect(calls).toHaveLength(1);const own=String(calls[0].params[0]);singles.push(own);return [await single(own,singles.filter(item=>item===own).length)];}
    expect(calls.map(call=>call.method)).toEqual(['eth_getBlockReceipts']);const number=Number(calls[0].params[0]);asked.push(number);
    const given=answer?.(number,asked.filter(n=>n===number).length);if(given!==undefined)return [await given];return [receiptsOf(chain.get(number)!)];
  };
  const recorder=createRecorder({store:own,rpc,readBlock:readBlock||(async number=>{const found=chain.get(number);if(!found)throw Error('unknown block');return found;}),methods:()=>({}),clock:()=>now,free:free||(()=>0.7),sleep:async ms=>{slept.push(ms);now+=ms;},timeoutMs:30,log:text=>{errors.push(text);}});
  const make=(number:number,count=1,at?:number)=>{const made=block(number,count,at);chain.set(number,made);return made;};
  const page=(filter:Partial<Filter>={})=>reader!.page({filter:{...EMPTY_FILTER,...filter},who:null,before:null,methods:()=>({})});
  return {recorder,make,asked,singles,errors,slept,page,store:own,advance:(ms:number)=>{now+=ms;}};
}

test('each block is read once with one call, in order, and an empty block costs none',async()=>{
  const {recorder,make,asked,page}=setup();
  recorder.offer(make(10,2));recorder.offer(make(11,0));recorder.offer(make(12));recorder.offer(make(12));await recorder.idle();
  expect(asked).toEqual([10,12]);const got=(await page())!;
  expect(got).toMatchObject({total:3,coverage:{from:10,to:12}});
  expect(got.items[0]).toMatchObject({block:12,position:0,ok:true,selector:'0x12345678',value:'5',fee:(21000n*20000000000n).toString(),gasUsed:'21000',gasLimit:'90000',nonce:3,movements:[{from:A,to:B,symbol:'USDC',raw:'1000000000000000000'}]});
});

test('blocks lost at a restart are asked again, and a refused call is repeated without skipping',async()=>{
  const {recorder,make,asked,page,slept}=setup({answer:(number,attempt)=>number===12&&attempt<4?Error('429 too many requests'):undefined});
  recorder.offer(make(10));await recorder.idle();make(11);make(12);recorder.offer(make(13));await recorder.idle();
  expect(asked).toEqual([10,11,12,12,12,12,13]);expect(await page()).toMatchObject({total:4,coverage:{from:10,to:13}});
  expect(slept.filter(ms=>ms>=500).slice(0,3)).toEqual([500,1000,2000]);
});

test('receipts that do not belong to the block are never written',async()=>{
  const wrong:Record<number,(own:OfferedBlock)=>unknown>={1:()=>null,2:own=>receiptsOf(own).slice(1),3:own=>receiptsOf(own).reverse(),4:own=>receiptsOf(own).map(row=>({...row,blockHash:hash(1)})),5:own=>receiptsOf(own).map(row=>({...row,status:'0x2'})),6:()=>[{}, {}],7:own=>receiptsOf(own).map(row=>({...row,gasUsed:'x'}))};
  let own!:OfferedBlock;const {recorder,make,asked,page}=setup({answer:(_,attempt)=>wrong[attempt]?.(own)});
  own=make(10,2);recorder.offer(own);await recorder.idle();
  expect(asked).toHaveLength(8);expect((await page())!.total).toBe(2);
});

test('a block that stays unreadable for ten minutes is left out and the coverage says so',async()=>{
  const {recorder,make,page,errors}=setup({answer:number=>number===11?null:undefined});
  recorder.offer(make(10));recorder.offer(make(11));recorder.offer(make(12));await recorder.idle();
  expect(await page()).toMatchObject({total:1,coverage:{from:12,to:12}});expect(errors.some(text=>text.includes('11'))).toBe(true);
});

test('a block too large for one answer is read receipt by receipt, and what was read is not asked again',async()=>{
  let own!:OfferedBlock;const {recorder,make,asked,singles,page}=setup({answer:number=>{if(number===11)throw new AnswerTooLarge();return undefined;},
    single:(wanted,attempt)=>wanted===own.transactions[1].hash&&attempt===1?Error('429'):receiptsOf(own).find(row=>row.transactionHash===wanted)});
  recorder.offer(make(10));own=make(11,3);recorder.offer(own);recorder.offer(make(12));await recorder.idle();
  const [a,b,c]=own.transactions.map(tx=>tx.hash);expect(asked).toEqual([10,11,12]);expect(singles).toEqual([a,b,b,c]);
  expect(await page()).toMatchObject({total:5,coverage:{from:10,to:12}});
});

test('a single receipt that is too large leaves its own result unknown, and nothing else is lost',async()=>{
  let own!:OfferedBlock;const {recorder,make,slept,page}=setup({answer:number=>{if(number===11)throw new AnswerTooLarge();return undefined;},single:wanted=>{if(wanted===own.transactions[1].hash)throw new AnswerTooLarge();return receiptsOf(own).find(row=>row.transactionHash===wanted);}});
  recorder.offer(make(10));own=make(11,3);recorder.offer(own);recorder.offer(make(12));await recorder.idle();
  const got=(await page())!;expect(got).toMatchObject({total:5,matched:5,coverage:{from:10,to:12}});expect(slept.filter(ms=>ms>=500)).toEqual([]);
  expect(got.items[2]).toMatchObject({hash:own.transactions[1].hash,from:A,to:B,ok:null,fee:null,gasUsed:null,gasPrice:null,movements:null,value:'5'});
  expect((await page({result:'ok'}))!.matched).toBe(4);expect((await page({result:'failed'}))!.matched).toBe(0);
});

test('reading one by one ends after ten minutes too',async()=>{
  const all=setup({answer:number=>{if(number===11)throw new AnswerTooLarge();return undefined;},single:wanted=>{all.advance(240_000);return receiptsOf(own).find(row=>row.transactionHash===wanted);}}),own=all.make(11,9);
  all.recorder.offer(all.make(10));all.recorder.offer(own);all.recorder.offer(all.make(12));await all.recorder.idle();
  expect(all.singles.length).toBeLessThan(6);expect(await all.page()).toMatchObject({total:1,coverage:{from:12,to:12}});
});

test('a node that never answers does not hold the recorder for good',async()=>{
  const {recorder,make,asked,page}=setup({answer:(_,attempt)=>attempt===1?new Promise(()=>{}):undefined});
  recorder.offer(make(10));await recorder.idle();expect(asked).toEqual([10,10]);expect((await page())!.total).toBe(1);
});

test('far behind, it goes on from the present instead of chasing',async()=>{
  const {recorder,make,asked,page}=setup();
  recorder.offer(make(10));await recorder.idle();recorder.offer(make(5000));await recorder.idle();
  expect(asked).toEqual([10,5000]);expect(await page()).toMatchObject({coverage:{from:5000,to:5000}});
  // Blocks the indexer is only now catching up with are older than an hour: they are not recorded.
  recorder.offer(make(5001,1,NOW/1000-4000));await recorder.idle();expect(asked).toHaveLength(2);
});

test('offer never throws, whatever it is given, and a failing file only leaves a line in the log',async()=>{
  const {recorder}=setup();for(const bad of [null,{},{number:1n},{number:'x',transactions:[]}])expect(()=>recorder.offer(bad as never)).not.toThrow();
  let fails=2;const real=openRecord(join(folder,'w.sqlite'));closing.push(real);
  const flaky:RecordStore={...real,add:(...given)=>{if(fails-->0)throw Error('disk I/O error');real.add(...given);}};
  const second=setup({store:flaky});second.recorder.offer(second.make(10));await second.recorder.idle();
  expect(second.errors.join()).toContain('disk I/O error');expect(real.newest()?.number).toBe(10);
});

test('a nearly full disk stops the record, and it starts again when there is room',async()=>{
  let free=0.1;const {recorder,make,asked,page,errors,advance}=setup({free:()=>free});
  recorder.offer(make(10));await recorder.idle();expect(asked).toEqual([]);expect(await page()).toBeNull();expect(errors).toHaveLength(1);
  free=0.5;advance(61_000);recorder.offer(make(11));await recorder.idle();expect(await page()).toMatchObject({coverage:{from:11,to:11}});
});

test('an unusable file leaves the indexer alone',()=>{
  const main=new Database(':memory:');closing.push(main);const said:unknown[]=[],real=console.error;console.error=(...text)=>{said.push(text);};
  try{const offer=startRecorder(main,async()=>[],async()=>block(1),join(folder,'no','such','folder.sqlite'));expect(()=>{offer(block(1));offer(block(2));}).not.toThrow();}finally{console.error=real;}
  expect(said).toHaveLength(1);
});
