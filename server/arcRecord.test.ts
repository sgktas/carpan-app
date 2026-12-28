import {afterAll,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {LiveTx} from '../src/chain-explorer';
import {EMPTY_FILTER,KIND_GROUPS,matchesFilter,type Filter} from '../src/tx-filter';
import {describeTransaction} from '../src/tx-sentence';
import {openRecord,openRecordReader,type RecordBlock,type RecordTx} from './arcRecord';
import live from './fixtures/arc-live-20261222.json';

const folder=mkdtempSync(join(tmpdir(),'carpan-record-')),closing:{close():void}[]=[];let files=0;
afterAll(()=>{for(const item of closing)item.close();rmSync(folder,{recursive:true,force:true});});
const fresh=()=>{const path=join(folder,`r${files++}.sqlite`),store=openRecord(path),reader=openRecordReader(path,{stretch:7,turn:3})!;closing.push(store,reader);return {path,store,reader};};
const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),T='0x'+'d4'.repeat(20),AT=1_798_000_000;
const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const plain=(n:number,extra:Partial<RecordTx>={}):RecordTx=>({hash:hash(n),from:A,to:B,created:null,ok:true,selector:null,value:'1000000000000000000',gasUsed:'21000',gasLimit:'30000',gasPrice:'20000000000',nonce:n,movements:[],...extra});
const filter=(extra:Partial<Filter>={}):Filter=>({...EMPTY_FILTER,...extra});

/** The captured live minute, as the recorder would have seen it. */
const real=(live as unknown as {transactions:LiveTx[]}).transactions.filter(tx=>tx.ok!==null&&tx.gasUsed&&tx.gasPrice).sort((a,b)=>a.block-b.block||a.position!-b.position!);
const methods=Object.fromEntries(real.flatMap(tx=>tx.selector&&tx.method&&tx.method!==tx.selector?[[tx.selector,tx.method]]:[]));
const positions=new Map<string,number>();
const realBlocks=():RecordBlock[]=>{
  const first=real[0].block,last=real.at(-1)!.block,out:RecordBlock[]=[];
  for(let number=first;number<=last;number++){const own=real.filter(tx=>tx.block===number);own.forEach((tx,i)=>positions.set(tx.hash,i));
    out.push({number,at:AT+Math.floor((number-first)/2),txs:own.map(tx=>({hash:tx.hash,from:tx.from,to:tx.to,created:tx.created,ok:tx.ok!,selector:tx.selector,value:tx.value,gasUsed:tx.gasUsed!,gasLimit:tx.gasLimit||'0',gasPrice:tx.gasPrice!,nonce:tx.nonce||0,movements:tx.movements||[]}))});}
  return out;
};
/** What the record stands for, told by the screen's own rules. */
const asLive=(block:RecordBlock):LiveTx[]=>block.txs.map((tx,position)=>({hash:tx.hash,from:tx.from,to:tx.to,created:tx.created,block:block.number,position,timestamp:new Date(block.at*1000).toISOString(),ok:tx.ok,selector:tx.selector,
  method:tx.selector&&(methods[tx.selector]||tx.selector),value:tx.value,fee:(BigInt(tx.gasUsed)*BigInt(tx.gasPrice)).toString(),gasUsed:tx.gasUsed,gasLimit:tx.gasLimit,gasPrice:tx.gasPrice,nonce:tx.nonce,movements:tx.movements}));

test('every filter gives the same rows as the rules of the screen, on real transactions',async()=>{
  const {store,reader}=fresh(),blocks=realBlocks();for(const block of blocks)store.add(block,methods);
  const all=blocks.flatMap(asLive).reverse(),tokens=[...new Set(all.flatMap(tx=>tx.movements!.map(item=>item.token)))].slice(0,12),people=[...new Set(all.flatMap(tx=>[tx.from,tx.to||tx.created!]))].slice(0,25);
  const asked:Filter[]=[filter(),filter({result:'ok'}),filter({result:'failed'}),...KIND_GROUPS.map(group=>filter({kinds:[group.id]})),filter({kinds:['swap','transfer']}),...tokens.map(token=>filter({token})),
    ...['0.000001','1','25','1000'].flatMap(min=>[filter({min}),filter({min,token:'0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1'}),filter({min,kinds:['call','swap']})]),...people.map(who=>filter({who})),filter({who:people[0],result:'failed'})];
  let some=0;
  for(const one of asked){
    const expected=all.filter(tx=>matchesFilter(tx,one,null)),got:string[]=[];let next:string|null=null,matched=-1;
    do{const page=(await reader.page({filter:one,who:one.who==='all'?null:[one.who],before:next,methods:()=>methods}))!;got.push(...page.items.map(tx=>tx.hash));next=page.next;matched=page.matched;expect(page.items.length).toBeLessThanOrEqual(100);}while(next);
    expect(got).toEqual(expected.map(tx=>tx.hash));expect(matched).toBe(expected.length);if(expected.length)some++;
  }
  expect(some).toBeGreaterThan(30);
  const page=(await reader.page({filter:filter(),who:null,before:null,methods:()=>methods}))!;
  expect(page.total).toBe(all.length);expect(Object.values(page.kinds).reduce((a,b)=>a+b,0)).toBe(all.length);
  expect(page.coverage).toEqual({from:blocks[0].number,to:blocks.at(-1)!.number,fromAt:new Date(blocks[0].at*1000).toISOString(),toAt:new Date(blocks.at(-1)!.at*1000).toISOString()});
});

test('a row comes back whole, with the sentence it had',async()=>{
  const {store,reader}=fresh(),blocks=realBlocks(),faces=new Map(real.flatMap(tx=>tx.movements||[]).map(item=>[item.token,{symbol:item.symbol,decimals:item.decimals}]));
  for(const block of blocks)store.add(block,methods);
  const wanted=new Map(blocks.flatMap(asLive).map(tx=>[tx.hash,tx]));
  for(const tx of (await reader.page({filter:filter(),who:null,before:null,methods:()=>methods,faces:token=>faces.get(token)}))!.items){
    const own=wanted.get(tx.hash)!;expect(tx).toEqual({...own,movements:own.movements!.map(({quantity:_,...item})=>item)});
    expect(describeTransaction(tx).kind).toBe(describeTransaction(own).kind);
  }
});

test('coverage starts again after a gap and never claims the missing block',async()=>{
  const {store,reader}=fresh();
  store.add({number:10,at:AT,txs:[plain(1)]},{});store.add({number:11,at:AT+1,txs:[]},{});store.add({number:13,at:AT+2,txs:[plain(2)]},{});store.add({number:14,at:AT+3,txs:[]},{});
  const page=(await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!;
  expect(page.coverage).toMatchObject({from:13,to:14});expect(page.items.map(tx=>tx.hash)).toEqual([hash(2)]);expect(page.total).toBe(1);
  expect(store.newest()).toEqual({number:14,at:AT+3});
  // An older or repeated block changes nothing.
  store.add({number:14,at:AT+3,txs:[plain(9)]},{});store.add({number:12,at:AT+2,txs:[plain(9)]},{});
  expect((await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!.total).toBe(1);
});

test('nothing older than 24 hours is told, and pruning leaves nothing of it behind',async()=>{
  const {store,reader,path}=fresh();
  const moved=plain(1,{selector:'0x12345678',movements:[{from:B,to:T,token:T,symbol:'',decimals:null,raw:'5',nftId:null,trusted:true},{from:B,to:A,token:T,symbol:'',decimals:null,raw:null,nftId:'7',trusted:true}]});
  store.add({number:10,at:AT,txs:[moved]},{});store.add({number:11,at:AT+1,txs:[plain(2,{from:T})]},{});
  for(let i=2;i<=5;i++)store.add({number:10+i,at:AT+86400*i/5+1,txs:[plain(10+i)]},{});
  store.add({number:16,at:AT+86402,txs:[plain(16)]},{});
  expect((await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!).toMatchObject({total:5,coverage:{from:12,to:16}});
  while(store.prune());store.tidy();
  // The block that opened the run is gone by now; the run itself is not.
  expect(store.prune()).toBe(false);store.add({number:17,at:AT+86403,txs:[]},{});store.prune();
  expect((await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!).toMatchObject({total:5,coverage:{from:12,to:17}});
  const db=new Database(path);closing.push(db);
  const count=(sql:string)=>(db.query(sql).get() as {n:number}).n;
  expect(count('SELECT COUNT(*) n FROM tx')).toBe(5);expect(count('SELECT COUNT(*) n FROM detail')).toBe(5);expect(count('SELECT COUNT(*) n FROM blocks')).toBe(6);
  expect(count('SELECT COUNT(*) n FROM marks WHERE id<1200000')).toBe(0);
  expect(count(`SELECT COUNT(*) n FROM who WHERE address=x'${T.slice(2)}'`)).toBe(0);expect(count(`SELECT COUNT(*) n FROM who WHERE address=x'${A.slice(2)}'`)).toBe(1);
  expect((await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!.items.at(-1)!.from).toBe(A);
});

test('a method name learned later corrects the type of the rows already written',async()=>{
  const {store,reader}=fresh(),X='0x'+'e5'.repeat(20),move=(token:string)=>({from:A,to:B,token,symbol:'',decimals:null,raw:'5',nftId:null,trusted:true});
  store.add({number:10,at:AT,txs:[plain(1,{selector:'0x88316456',movements:[move(T),move(X)]}),plain(2,{selector:'0x11111111',movements:[move(T),move(X)]})]},{});
  const of=async(kind:'mint'|'call')=>(await reader.page({filter:filter({kinds:[kind]}),who:null,before:null,methods:()=>({})}))!.items.map(tx=>tx.hash);
  expect(await of('mint')).toEqual([]);store.learn({'0x88316456':'mint','0x11111111':'swap'});
  expect(await of('mint')).toEqual([hash(1)]);expect(await of('call')).toEqual([hash(2)]);
});

test('search looks through the whole record',async()=>{
  const {store,reader}=fresh();
  const named=plain(0xabc,{selector:'0x12345678',movements:[{from:B,to:A,token:T,symbol:'',decimals:null,raw:'5',nftId:null,trusted:true}]});
  store.add({number:100,at:AT,txs:[named]},{});store.add({number:101,at:AT+1,txs:[plain(2,{to:T})]},{});store.add({number:2000,at:AT+2,txs:[]},{});
  const {store:s2,reader:r2}=fresh();s2.add({number:100,at:AT,txs:[named]},{});s2.add({number:101,at:AT+1,txs:[plain(2,{to:T})]},{});
  const find=async(text:string,extra={})=>(await r2.page({filter:filter(),who:null,before:null,methods:()=>({}),search:{text,selectors:[],tokens:[],parties:[],...extra}}))!.items.map(tx=>tx.hash);
  expect(await find(hash(0xabc))).toEqual([hash(0xabc)]);expect(await find('0xABC')).toEqual([]);expect(await find('0x'+'0'.repeat(61)+'abc')).toEqual([hash(0xabc)]);expect(await find('0x'+'0'.repeat(40))).toHaveLength(2);
  expect(await find(T)).toEqual([hash(2),hash(0xabc)]);expect(await find('0xd4d4')).toEqual([hash(2),hash(0xabc)]);expect(await find('b2b2')).toEqual([hash(0xabc)]);
  expect(await find('101')).toEqual([hash(2)]);expect(await find('10')).toEqual([]);expect(await find('0x1234')).toEqual([hash(0xabc)]);expect(await find('zzz')).toEqual([]);
  expect(await find('claim',{selectors:['0x12345678']})).toEqual([hash(0xabc)]);expect(await find('foo',{tokens:[T]})).toEqual([hash(0xabc)]);expect(await find('pool',{parties:[T]})).toEqual([hash(2)]);
  expect(await find("%'_")).toEqual([]);void reader;
});

test('a missing file has no reader, and a file of another version is started again',async()=>{
  expect(openRecordReader(join(folder,'none.sqlite'))).toBeNull();
  const path=join(folder,'old.sqlite'),old=new Database(path,{create:true});old.exec('CREATE TABLE tx(x);PRAGMA user_version=99');old.close();
  expect(openRecordReader(path)).toBeNull();
  const store=openRecord(path);closing.push(store);store.add({number:1,at:AT,txs:[plain(1)]},{});
  const reader=openRecordReader(path)!;closing.push(reader);expect((await reader.page({filter:filter(),who:null,before:null,methods:()=>({})}))!.total).toBe(1);
});
test('an empty record has no page',async()=>{expect(await fresh().reader.page({filter:filter(),who:null,before:null,methods:()=>({})})).toBeNull();});

test('counting a day with many addresses lets others have their turn all the way through',async()=>{
  const {store,reader}=fresh();store.add({number:1,at:AT,txs:Array.from({length:70},(_,n)=>plain(n+1,{to:`0x${(n+1).toString(16).padStart(40,'0')}`}))},{});
  let turns=0,going=true;const other=()=>{turns++;if(going)setImmediate(other);};setImmediate(other);const found=await reader.targets(AT,AT+1);going=false;
  expect(found.size).toBe(70);expect(turns).toBeGreaterThanOrEqual(10);
});
