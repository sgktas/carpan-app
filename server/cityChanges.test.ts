import {afterAll,expect,spyOn,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openRecord,openRecordReader,type RecordTx} from './arcRecord';
import {createCityChanges,KEPT_COUNTS} from './cityChanges';
import {FIXED} from './cityNames';
import {createCityPlaces} from './cityPlaces';
import {initProjectAddresses} from './projectAddresses';

const folder=mkdtempSync(join(tmpdir(),'carpan-city-changes-')),closing:{close():void}[]=[];let files=0,nonce=0;
afterAll(()=>{for(const item of closing)item.close();rmSync(folder,{recursive:true,force:true});});
const address=(pair:string)=>'0x'+pair.repeat(20),A=address('a1'),B=address('b2'),C=address('c3'),SENDER=address('e5'),USDC=FIXED[0].address,EURC=FIXED[3].address,ZERO='0x'+'0'.repeat(40);
const HOUR=3600,DAY=24*HOUR,MIDNIGHT=Date.UTC(2026,11,29)/1000;
const main=()=>{const db=new Database(':memory:');db.run('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,official_domain TEXT NOT NULL,status TEXT NOT NULL,is_demo INTEGER NOT NULL)');initProjectAddresses(db);closing.push(db);return db;};
const sent=(to:string,extra:Partial<RecordTx>={}):RecordTx=>({hash:'0x'+(++nonce).toString(16).padStart(64,'0'),from:SENDER,to,created:null,ok:true,selector:'0x12345678',value:'0',gasUsed:'21000',gasLimit:'30000',gasPrice:'1',nonce,movements:[],...extra});
const paid=(usdc:number,to=B,extra:Partial<RecordTx>={})=>sent(to,{selector:null,value:(BigInt(usdc)*10n**18n).toString(),...extra});
const times=(n:number,to:string)=>Array.from({length:n},()=>sent(to));
/** Whole days one after another: a block every ten minutes, and the list counted just after each midnight. */
async function days(...list:{txs:Record<number,RecordTx[]>;from?:number;skip?:boolean}[]){
  const path=join(folder,`d${files++}.sqlite`),store=openRecord(path),db=main(),reader=openRecordReader(path)!;closing.push(store,reader);let now=0,number=1000;
  const places=createCityPlaces(db,{open:()=>reader,clock:()=>now*1000}),answers:ReturnType<typeof places.current>[]=[];
  for(const [n,{txs,from=0,skip=false}] of list.entries()){
    const start=MIDNIGHT+n*DAY,moments=new Set(Object.keys(txs).map(at=>start+Number(at)));for(let at=start+from;at<start+DAY;at+=600)moments.add(at);if(skip||from)number+=5;
    for(const at of [...moments].sort((a,b)=>a-b))store.add({number:number++,at,txs:txs[at-start]||[]},{});
    store.add({number:number++,at:start+DAY,txs:[]},{});now=start+DAY+5;await places.refresh();answers.push(places.current());
  }
  return {db,answers,places,reader,at:(seconds:number)=>{now=seconds;}};
}

test('two whole days tell the new building, the one that grew most and the largest payment',async()=>{
  const large=paid(700),{answers}=await days({txs:{[HOUR]:[...times(6,A),...times(2,USDC),paid(9000)]}},{txs:{[HOUR]:[...times(8,A),...times(9,USDC),...times(3,C)],[2*HOUR]:[paid(20),large]}});
  expect(answers[0].changed).toBeNull();const {changed,buildings}=answers[1],slot=(to:string)=>buildings.find(item=>item.address===to)!.slot;
  // USDC grew by seven; the new building is told as new only.
  expect(changed).toEqual({day:MIDNIGHT+DAY,fresh:{slot:slot(C),was:0},grown:{slot:0,was:2},paid:{hash:large.hash,at:MIDNIGHT+DAY+2*HOUR,coin:'USDC',units:700_000_000}});
});

test('a building is new because yesterday\'s city did not have it, whatever it counted',async()=>{
  const busy=Object.fromEntries(Array.from({length:11},(_,i)=>[HOUR+i,times(5,address((0x20+i).toString(16)))])),{answers}=await days({txs:{...busy,[2*HOUR]:times(2,C)}},{txs:{...busy,[2*HOUR]:times(9,C)}});
  const {changed,buildings}=answers[1];expect(changed!.fresh).toEqual({slot:buildings.find(item=>item.address===C)!.slot,was:2});expect(changed!.grown).toBeNull();
});

test('only two whole days that follow each other are compared',async()=>{
  const day={txs:{[22*HOUR]:times(3,A)}},more={txs:{[22*HOUR]:times(5,A)}};
  expect((await days({...day,from:3*HOUR},more)).answers[1].changed).toBeNull();
  const short=await days(day,{...more,from:3*HOUR},more,{txs:{[22*HOUR]:times(9,A)}});
  expect(short.answers.map(item=>item.changed?.grown??null)).toEqual([null,null,null,{slot:10,was:5}]);
  // The third day in between was never counted.
  const gap=await days(day,{...more,from:6*HOUR},more);expect(gap.answers[2].changed).toBeNull();
});

test('a payment goes from one address to another, and it went through',async()=>{
  const move=(from:string,to:string,token:string,raw:string)=>[{from,to,token,symbol:'',decimals:null,raw,nftId:null,trusted:true}];
  const euro=sent(EURC,{movements:move(SENDER,B,EURC,'50000000')}),{answers,reader}=await days({txs:{}},{txs:{[HOUR]:[paid(900,SENDER),paid(800,B,{ok:false}),sent(USDC,{movements:move(ZERO,B,USDC,'999000000000000000000')}),sent(USDC,{movements:move(SENDER,ZERO,USDC,'999000000000000000000')}),euro,paid(40)]}});
  expect(answers[1].changed!.paid).toEqual({hash:euro.hash,at:MIDNIGHT+DAY+HOUR,coin:'EURC',units:50_000_000});
  expect(await reader.largest(MIDNIGHT+DAY+2*HOUR,MIDNIGHT+2*DAY)).toBeNull();
});

test('an old comparison is not told as yesterday',async()=>{
  const one=await days({txs:{[HOUR]:times(3,A)}},{txs:{[HOUR]:times(5,A)}}),end=MIDNIGHT+2*DAY;
  // The next midnight has its own count a few minutes later; after that the day is no longer yesterday.
  one.at(end+DAY+600);expect(one.places.current().changed?.grown).toEqual({slot:10,was:3});one.at(end+DAY+2*HOUR);expect(one.places.current().changed).toBeNull();
});

test('a quiet day has nothing to tell',async()=>{expect((await days({txs:{[HOUR]:times(3,A)}},{txs:{[HOUR]:times(3,A)}})).answers[1].changed).toBeNull();});

test('the days are kept small, and an address that was left out is unknown, not zero',()=>{
  const db=main(),changes=createCityChanges(db),many=new Map(Array.from({length:KEPT_COUNTS+50},(_,i)=>['0x'+(i+1).toString(16).padStart(40,'0'),KEPT_COUNTS+60-i])),last='0x'+(KEPT_COUNTS+50).toString(16).padStart(40,'0'),span=(n:number)=>({from:MIDNIGHT+n*DAY,to:MIDNIGHT+(n+1)*DAY});
  changes.keep('2026-12-29',span(0),many,[],null);changes.keep('2026-12-30',span(1),new Map([[last,7],[A,3]]),[{slot:10,address:last},{slot:11,address:A}],null);
  expect(changes.current([{slot:10,address:last,count:7},{slot:11,address:A,count:3}],MIDNIGHT+2*DAY)).toEqual({day:MIDNIGHT+DAY,fresh:{slot:10,was:null},grown:null,paid:null});
  changes.keep('2026-12-31',span(2),new Map(),[],null);expect(db.query('SELECT day FROM city_days ORDER BY day').all()).toEqual([{day:'2026-12-30'},{day:'2026-12-31'}]);
});

test('a payment that cannot be read does not hold the building list back',async()=>{
  const path=join(folder,`d${files++}.sqlite`),store=openRecord(path),db=main(),real=openRecordReader(path)!;closing.push(store,real);let number=1;
  for(let at=MIDNIGHT;at<=MIDNIGHT+DAY;at+=600)store.add({number:number++,at,txs:at===MIDNIGHT+HOUR?times(3,A):[]},{});
  const quiet=spyOn(console,'error').mockImplementation(()=>{}),places=createCityPlaces(db,{open:()=>({...real,largest:async()=>{throw new Error('disk');}}),clock:()=>(MIDNIGHT+DAY+5)*1000});
  try{expect(await places.refresh()).toBe(true);expect(places.current().buildings[10]).toMatchObject({address:A,count:3});}finally{quiet.mockRestore();}
});
