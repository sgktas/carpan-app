import {afterAll,expect,test} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ARC_BRIDGES} from '../src/arc-bridges';
import type {LiveTx,TxMovement} from '../src/chain-explorer';
import type {CityAnswer} from '../src/city/contract';
import recording from '../src/city/assets/recording.json';
import {openRecord,openRecordReader} from './arcRecord';
import {cityAway,cityEvent,cityOwn} from './cityEvents';
import live from './fixtures/arc-live-20261222.json';

const ZERO='0x'+'0'.repeat(40),A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),POOL='0x'+'c3'.repeat(20),FOREIGN='0x'+'d4'.repeat(20),OTHER='0x'+'d5'.repeat(20);
const USDC='0x3600000000000000000000000000000000000000',EURC='0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1',BRIDGE=ARC_BRIDGES[1].address;
const usdc=(millionths:number)=>(BigInt(millionths)*10n**12n).toString();
const move=(from:string,to:string,token:string,raw:string|number,symbol=''):TxMovement=>({from,to,token,symbol,decimals:null,raw:String(raw),nftId:null,trusted:true});
const tx=(extra:Partial<LiveTx>={}):LiveTx=>({hash:'0x'+'1'.repeat(64),from:A,to:POOL,created:null,block:7,position:0,timestamp:'2026-12-28T15:12:07.000Z',ok:true,selector:'0x12345678',method:null,value:'0',fee:'1',gasUsed:'1',gasLimit:'1',gasPrice:'1',nonce:1,movements:[],...extra});
const told=(extra:Partial<LiveTx>)=>{const {say,coin,units}=cityEvent(tx(extra));return [say,coin,units];};
const SAYS=['failed','unread','in','out','bridge','swap','moved','sent','approve','pool','create','app'];

test('the result comes before everything else',()=>{
  expect(told({to:BRIDGE,ok:false,movements:[move(ZERO,A,USDC,usdc(5))]})).toEqual(['failed',null,0]);
  expect(told({to:BRIDGE,ok:null,movements:null})).toEqual(['unread',null,0]);
  expect(told({to:null,ok:false})).toEqual(['failed',null,0]);expect(told({ok:null,movements:[move(A,B,USDC,usdc(5))]})).toEqual(['unread',null,0]);
});

test('a bridge tells its direction only from USDC or EURC',()=>{
  expect(told({to:BRIDGE,movements:[move(ZERO,A,USDC,usdc(5_000_000))]})).toEqual(['in','USDC',5_000_000]);
  expect(told({to:ARC_BRIDGES[0].address,movements:[move(A,ARC_BRIDGES[0].address,EURC,7_000_000),move(ARC_BRIDGES[0].address,ZERO,EURC,7_000_000)]})).toEqual(['out','EURC',7_000_000]);
  expect(told({to:BRIDGE,movements:[move(ZERO,A,USDC,usdc(5)),move(A,ZERO,EURC,3)]})[0]).toBe('bridge');
  expect(told({to:BRIDGE,movements:[move(ZERO,A,FOREIGN,5)]})).toEqual(['bridge',null,0]);
  expect(told({to:BRIDGE,movements:[]})).toEqual(['bridge',null,0]);
  // Money that only passes by a bridge has no direction; its amount is told by the sentence.
  expect(told({to:BRIDGE,movements:[move(A,B,USDC,usdc(9))]})).toEqual(['bridge','USDC',9]);
  // Too small to be written in millionths: there is nothing to say about a direction.
  expect(told({to:BRIDGE,movements:[move(ZERO,A,USDC,'5')]})).toEqual(['bridge',null,0]);
  // A mint outside the bridges is not an arrival.
  expect(told({movements:[move(ZERO,A,USDC,usdc(5))]})[0]).toBe('moved');
});

test('the bridge amount is the largest movement in that direction',()=>{
  expect(told({to:BRIDGE,movements:[move(ZERO,B,USDC,usdc(400_000)),move(ZERO,A,USDC,usdc(50_000_000_000)),move(A,B,USDC,usdc(60_000_000_000))]})).toEqual(['in','USDC',50_000_000_000]);
});

test('amounts are millionths of the coin',()=>{
  expect(told({selector:null,to:B,value:'1000000000000'})).toEqual(['sent','USDC',1]);
  expect(told({movements:[move(A,B,EURC,250_000_000)]})).toEqual(['sent','EURC',250_000_000]);
  expect(told({selector:null,to:B,value:'999999999999'})).toEqual(['app',null,0]);
});

test('of USDC and EURC the larger is told, USDC when equal',()=>{
  const both=(a:number,b:number)=>told({movements:[move(A,POOL,USDC,usdc(a)),move(POOL,A,EURC,b)]});
  expect(both(5,9)).toEqual(['swap','EURC',9]);expect(both(9,5)).toEqual(['swap','USDC',9]);expect(both(5,5)).toEqual(['swap','USDC',5]);
});

test('each sentence of the record finds its own',()=>{
  expect(told({selector:'0x095ea7b3',to:USDC})).toEqual(['approve',null,0]);
  expect(told({to:null,created:B})).toEqual(['create',null,0]);
  expect(told({method:'addLiquidity',movements:[move(A,POOL,USDC,usdc(5)),move(A,POOL,FOREIGN,7)]})).toEqual(['pool','USDC',5]);
  expect(told({movements:[move(A,POOL,USDC,usdc(5)),move(ZERO,A,FOREIGN,7)]})).toEqual(['pool','USDC',5]);
  expect(told({movements:[move(POOL,B,USDC,usdc(5))]})).toEqual(['moved','USDC',5]);
  expect(cityEvent(tx({to:null,created:B})).to).toBe(B);
  expect(cityEvent(tx())).toEqual({hash:'0x'+'1'.repeat(64),block:7,at:Date.UTC(2026,11,28,15,12,7)/1000,say:'app',coin:null,units:0,to:POOL});
});

test('a token that calls itself USDC is never money',()=>{
  expect(told({movements:[move(POOL,B,FOREIGN,usdc(5_000_000),'USDC')]})).toEqual(['app',null,0]);
  expect(told({movements:[move(A,B,FOREIGN,usdc(5_000_000),'USDC')]})).toEqual(['app',null,0]);
});

test('recorded live minute: every event has a known sentence',()=>{
  const events=(live as unknown as {transactions:LiveTx[]}).transactions.map(cityEvent);expect(events.length).toBeGreaterThan(100);
  for(const event of events){expect(SAYS).toContain(event.say);expect(Number.isSafeInteger(event.units)&&event.units>=0).toBe(true);expect(event.coin===null).toBe(event.units===0);}
  expect(new Set(events.map(event=>event.say)).size).toBeGreaterThanOrEqual(5);
});

test('recent returns the last seconds up to the newest block, oldest first',()=>{
  const folder=mkdtempSync(join(tmpdir(),'carpan-recent-')),path=join(folder,'r.sqlite'),store=openRecord(path),reader=openRecordReader(path)!;
  afterAll(()=>{reader.close();store.close();rmSync(folder,{recursive:true,force:true});});
  const AT=1_798_000_000,hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0'),own=(n:number)=>({hash:hash(n),from:A,to:B,created:null,ok:true,selector:null,value:usdc(n),gasUsed:'1',gasLimit:'1',gasPrice:'1',nonce:n,movements:[]});
  expect(reader.recent(60,()=>({}))).toEqual([]);
  [[0,[own(1)]],[1,[own(2),own(3)]],[30,[]],[60,[own(4)]],[60,[own(5)]]].forEach(([after,txs],i)=>store.add({number:10+i,at:AT+(after as number),txs:txs as ReturnType<typeof own>[]},{}));
  const found=reader.recent(60,()=>({}));
  expect(found.map(item=>item.hash)).toEqual([2,3,4,5].map(hash));expect(found.map(cityEvent)[0]).toEqual({hash:hash(2),block:11,at:AT+1,say:'sent',coin:'USDC',units:2,to:B});
});

test('the recording is real and whole',()=>{
  const {events,buildings,counted,head}=recording as CityAnswer;
  expect(events).toHaveLength(1400);expect(new Set(events.map(event=>event.hash)).size).toBe(1400);expect(buildings).toHaveLength(21);expect(buildings.map(item=>item.slot)).toEqual(Array.from({length:21},(_,i)=>i));
  for(const [i,event] of events.entries()){expect(new Date(event.at*1000).toISOString().slice(0,10)).toBe('2026-12-28');expect(SAYS).toContain(event.say);if(i)expect(event.at).toBeGreaterThanOrEqual(events[i-1].at);}
  expect(counted).toEqual({from:events[0].at,to:events.at(-1)!.at});expect(head).toEqual({block:events.at(-1)!.block,at:events.at(-1)!.at});
  for(const item of buildings)expect(item.count).toBe(events.filter(event=>event.to===item.address&&event.say!=='create').length);
});

/* What one transaction was for the owner of an address. */
const own=(address:string,extra:Partial<LiveTx>)=>{const said=cityOwn(tx(extra),address);return said&&[said.way,said.coin,said.units,said.other];};

test('a payment comes to its receiver and leaves its sender, sent plainly or through the token',()=>{
  const plain={selector:null,to:B,value:usdc(250_000_000)},token={to:USDC,selector:'0xa9059cbb',movements:[move(A,B,USDC,usdc(250_000_000))]};
  for(const paid of [plain,token]){expect(own(B,paid)).toEqual(['in','USDC',250_000_000,A]);expect(own(A,paid)).toEqual(['out','USDC',250_000_000,B]);expect(own(OTHER,paid)).toBeNull();}
  expect(own(B,{to:EURC,movements:[move(A,B,EURC,7_000_000)]})).toEqual(['in','EURC',7_000_000,A]);
  expect(cityOwn(tx(plain),B)!.hash).toBe(tx().hash);
});

test('the owner is told only the own part of a payment to many',()=>{
  const many={movements:[move(A,B,USDC,usdc(5)),move(A,OTHER,USDC,usdc(900)),move(POOL,B,USDC,usdc(2))]};
  expect(own(B,many)).toEqual(['in','USDC',7,null]);expect(own(A,many)).toEqual(['out','USDC',905,null]);expect(own(OTHER,many)).toEqual(['in','USDC',900,A]);
});

test('money from the bridge has no sender',()=>{expect(own(A,{from:OTHER,to:BRIDGE,movements:[move(ZERO,A,USDC,usdc(50))]})).toEqual(['in','USDC',50,null]);});

test('without a payment only the own transactions of the address are told',()=>{
  const nothing=['act',null,0,null];
  expect(own(A,{ok:false,movements:[]})).toEqual(nothing);expect(own(A,{ok:null,movements:null})).toEqual(nothing);expect(own(A,{to:null,created:B})).toEqual(nothing);expect(own(A,{movements:[]})).toEqual(nothing);
  expect(own(A,{movements:[move(A,POOL,USDC,usdc(5)),move(POOL,A,EURC,4)]})).toEqual(nothing);expect(own(A,{movements:[move(A,POOL,USDC,usdc(5)),move(POOL,A,FOREIGN,9)]})).toEqual(nothing);
  expect(own(A,{selector:null,to:A,value:usdc(5)})).toEqual(nothing);
  // Somebody else moved nothing in the name of the owner, or paid in a token that borrows a name.
  expect(own(B,{movements:[move(B,OTHER,USDC,'0')]})).toBeNull();expect(own(B,{movements:[move(A,B,FOREIGN,'5000000','USDC')]})).toBeNull();expect(own(B,{selector:null,to:B,value:'5'})).toBeNull();expect(own(B,{selector:null,to:B,ok:false,value:usdc(5)})).toBeNull();
});

test('what came and what left are added up apart, each coin for itself',()=>{
  const at=(second:number,extra:Partial<LiveTx>)=>tx({hash:'0x'+String(second).padStart(64,'0'),timestamp:new Date(second*1000).toISOString(),...extra}),paid=(second:number,units:number,token=USDC,from=A,to=B)=>at(second,{to:token,selector:'0xa9059cbb',movements:[move(from,to,token,token===USDC?usdc(units):units)]});
  const list=[paid(9,5),paid(8,7,EURC),paid(7,3,USDC,B,A),at(6,{from:B,movements:[]}),paid(5,11),paid(4,13),at(3,{from:B,ok:false,movements:[]}),paid(2,900,USDC,A,OTHER)];
  const {since,newest,...sums}=cityAway(list,B,1);expect([since,sums]).toEqual([1,{in:{count:4,usdc:29,eurc:7},out:{count:1,usdc:3,eurc:0}}]);expect(newest.map(item=>[item.at,item.coin,item.units,item.other])).toEqual([[9,'USDC',5,A],[8,'EURC',7,A],[5,'USDC',11,A]]);
});
