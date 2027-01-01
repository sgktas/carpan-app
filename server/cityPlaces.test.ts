import {afterAll,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openRecord,openRecordReader,type RecordReader,type RecordTx} from './arcRecord';
import {FIXED,nameFor,PROJECTS} from './cityNames';
import {createCityPlaces,pickPlaces} from './cityPlaces';
import {initProjectAddresses} from './projectAddresses';

const folder=mkdtempSync(join(tmpdir(),'carpan-city-')),closing:{close():void}[]=[];let files=0;
afterAll(()=>{for(const item of closing)item.close();rmSync(folder,{recursive:true,force:true});});
const address=(pair:string)=>'0x'+pair.repeat(20),A=address('a1'),B=address('b2'),C=address('c3'),D=address('d4'),SENDER=address('e5');
const HOUR=3600,DAY=24*HOUR,MIDNIGHT=Date.UTC(2026,11,28)/1000;
const main=()=>{const db=new Database(':memory:');db.run('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,official_domain TEXT NOT NULL,status TEXT NOT NULL,is_demo INTEGER NOT NULL)');initProjectAddresses(db);closing.push(db);return db;};
let nonce=0;
const sent=(to:string|null,extra:Partial<RecordTx>={}):RecordTx=>({hash:'0x'+(++nonce).toString(16).padStart(64,'0'),from:SENDER,to,created:null,ok:true,selector:'0x12345678',value:'0',gasUsed:'21000',gasLimit:'30000',gasPrice:'1',nonce,movements:[],...extra});
/** A record with a block every ten minutes, and one more at every moment that `txs` names. */
function city({from,to,txs={},stretch=1000}:{from:number;to:number;txs?:Record<number,RecordTx[]>;stretch?:number}){
  const path=join(folder,`r${files++}.sqlite`),store=openRecord(path),db=main();let number=1000,counted=0,now=to;
  const extend=(start:number,end:number,own:Record<number,RecordTx[]>={})=>{
    const times=new Set<number>(Object.keys(own).map(Number));for(let at=start;at<=end;at+=600)times.add(at);times.add(end);
    for(const at of [...times].sort((a,b)=>a-b))store.add({number:number++,at,txs:own[at]||[]},{});
  };
  extend(from,to,txs);
  const real=openRecordReader(path,{stretch})!,reader:RecordReader={...real,targets:(a,b)=>{counted++;return real.targets(a,b);}};closing.push(store,real);
  return {db,reader,extend,skip:(blocks:number)=>{number+=blocks;},counts:()=>counted,at:(seconds:number)=>{now=seconds;},places:createCityPlaces(db,{open:()=>reader,clock:()=>now*1000})};
}

test('the first list comes from at least three hours of record',async()=>{
  const start=MIDNIGHT+9*HOUR,short=city({from:start,to:start+3*HOUR-60,txs:{[start+60]:[sent(A)]}});
  expect(await short.places.refresh()).toBe(false);
  const empty=short.places.current();expect(empty.counted).toBeNull();expect(empty.buildings.map(item=>item.slot)).toEqual([0,1,2,3,4,5,6,7,8,9]);expect(empty.buildings.every(item=>item.count===null)).toBe(true);
  const enough=city({from:start,to:start+3*HOUR,txs:{[start+60]:[sent(A),sent(A),sent(FIXED[0].address)],[start+3*HOUR]:[sent(A)]}});
  expect(await enough.places.refresh()).toBe(true);
  const {buildings,counted}=enough.places.current();expect(counted).toEqual({from:start,to:start+3*HOUR});
  expect(buildings.map(item=>[item.slot,item.count])).toEqual([[0,1],...[1,2,3,4,5,6,7,8,9].map(slot=>[slot,0]),[10,3]]);expect(buildings[10]).toEqual({slot:10,address:A,name:null,level:'address',source:null,count:3});
});

test('later lists come from the whole UTC day before',async()=>{
  const full=city({from:MIDNIGHT,to:MIDNIGHT+DAY,txs:{[MIDNIGHT]:[sent(A)],[MIDNIGHT+DAY-1]:[sent(A),sent(B)],[MIDNIGHT+DAY]:[sent(A),sent(C)]}});
  expect(await full.places.refresh()).toBe(true);
  const own=full.places.current();expect(own.counted).toEqual({from:MIDNIGHT,to:MIDNIGHT+DAY});
  expect(own.buildings.slice(10).map(item=>[item.address,item.count])).toEqual([[A,2],[B,1]]);
  const part=city({from:MIDNIGHT+3*HOUR,to:MIDNIGHT+DAY+60,txs:{[MIDNIGHT+4*HOUR]:[sent(B)]}});
  expect(await part.places.refresh()).toBe(true);expect(part.places.current().counted).toEqual({from:MIDNIGHT+3*HOUR,to:MIDNIGHT+DAY});
});

test('the first short list is followed by the next whole day',async()=>{
  const one=city({from:MIDNIGHT+HOUR,to:MIDNIGHT+5*HOUR,txs:{[MIDNIGHT+2*HOUR]:[sent(A)]}});
  expect(await one.places.refresh()).toBe(true);one.extend(MIDNIGHT+5*HOUR+600,MIDNIGHT+DAY,{[MIDNIGHT+20*HOUR]:[sent(B),sent(B)]});
  one.at(MIDNIGHT+DAY-1);expect(await one.places.refresh()).toBe(false);
  one.at(MIDNIGHT+DAY+5);expect(await one.places.refresh()).toBe(true);
  expect(one.places.current().counted).toEqual({from:MIDNIGHT+HOUR,to:MIDNIGHT+DAY});expect(one.places.current().buildings.slice(10).map(item=>[item.slot,item.address,item.count])).toEqual([[10,A,1],[11,B,2]]);
});

test('a finished day waits a little for its last blocks',async()=>{
  const late=city({from:MIDNIGHT,to:MIDNIGHT+DAY-30,txs:{[MIDNIGHT+HOUR]:[sent(A)]}});
  late.at(MIDNIGHT+DAY+10);expect(await late.places.refresh()).toBe(false);
  // A recorder that stopped does not hold the list back for ever.
  late.at(MIDNIGHT+DAY+HOUR);expect(await late.places.refresh()).toBe(true);expect(late.places.current().counted).toEqual({from:MIDNIGHT,to:MIDNIGHT+DAY-30});
});

test('a day with less than twenty unbroken hours keeps the old list',async()=>{
  for(const [gap,expected] of [[4*HOUR+60,false],[4*HOUR,true]] as const){
    const one=city({from:MIDNIGHT-4*HOUR,to:MIDNIGHT-60,txs:{[MIDNIGHT-HOUR]:[sent(A)]}});expect(await one.places.refresh()).toBe(true);const before=one.places.current();
    one.skip(5);one.extend(MIDNIGHT+gap,MIDNIGHT+DAY,{[MIDNIGHT+10*HOUR]:[sent(B)]});one.at(MIDNIGHT+DAY+5);
    expect(await one.places.refresh()).toBe(expected);
    if(expected)expect(one.places.current().buildings[10].address).toBe(B);else expect(one.places.current()).toEqual(before);
  }
});

test('the same day is counted once',async()=>{
  const one=city({from:MIDNIGHT,to:MIDNIGHT+DAY,txs:{[MIDNIGHT+60]:[sent(A)]}});
  expect(await Promise.all([one.places.refresh(),one.places.refresh()])).toEqual([true,true]);expect(one.counts()).toBe(1);
  one.at(MIDNIGHT+DAY+20*HOUR);expect(await one.places.refresh()).toBe(false);expect(one.counts()).toBe(1);
});

test('buildings that stay keep their place',()=>{
  const first=pickPlaces([],[{address:A,count:9},{address:B,count:8},{address:C,count:7}]);
  expect(first).toEqual([{slot:10,address:A},{slot:11,address:B},{slot:12,address:C}]);
  expect(pickPlaces(first,[{address:D,count:9},{address:C,count:5},{address:A,count:1}])).toEqual([{slot:10,address:A},{slot:11,address:D},{slot:12,address:C}]);
});

test('only direct targets count; fixed addresses never take a traffic place',async()=>{
  const at=MIDNIGHT+HOUR,many=Array.from({length:12},(_,i)=>address((0x20+i).toString(16)));
  const moved=sent(A,{movements:[{from:SENDER,to:D,token:C,symbol:'',decimals:null,raw:'5',nftId:null,trusted:true}]});
  const one=city({from:MIDNIGHT,to:MIDNIGHT+DAY,txs:{[at]:[moved,sent(A),sent(null,{created:B}),...Array.from({length:5},()=>sent(FIXED[0].address)),...[...many].reverse().map(to=>sent(to))]}});
  await one.places.refresh();const list=one.places.current().buildings;
  expect(list).toHaveLength(21);expect(list[0].count).toBe(5);
  // A was called twice; the others once each, so the lower addresses come in.
  expect(list.slice(10).map(item=>item.address)).toEqual([A,...many.slice(0,10)]);
});

test('names: fixed, one approved project, reviewed contract name, otherwise none',()=>{
  const db=main(),add=(id:string,to:string,extra:{status?:string;demo?:number;revoked?:string}={})=>{
    db.run('INSERT INTO projects VALUES(?,?,?,?,?)',[id,`Project ${id}`,`${id}.example`,extra.status||'approved',extra.demo||0]);
    db.run('INSERT INTO project_addresses VALUES(?,?,?,?,?,?,?,?,?,?)',[id,id,to,'contract','Router',`https://${id}.example/contracts`,'note','admin','2026-12-01T00:00:00Z',extra.revoked||null]);
  };
  const none={name:null,level:'address',source:null} as const;
  expect(FIXED.map(item=>item.slot)).toEqual([0,1,2,3,4,5,6,7,8,9]);
  for(const item of FIXED){expect(nameFor(db,item.address)).toEqual({name:item.name,level:'verified',source:item.source});expect(item.address).toMatch(/^0x[0-9a-f]{40}$/);expect(item.source).toStartWith('https://');}
  expect(nameFor(db,A)).toEqual(none);add('one',A);expect(nameFor(db,A)).toEqual({name:'Project one',level:'verified',source:'https://one.example/contracts'});
  add('two',A);expect(nameFor(db,A)).toEqual(none);
  add('demo',B,{demo:1});add('gone',C,{revoked:'2026-12-02T00:00:00Z'});add('new',D,{status:'pending'});for(const to of [B,C,D])expect(nameFor(db,to)).toEqual(none);
  // A project that the city knows by name: what the team looked at in the table goes first, and two claims leave no name.
  const [known,{name,source}]=Object.entries(PROJECTS)[0];expect(nameFor(db,known)).toEqual({name,level:'verified',source});add('first',known);expect(nameFor(db,known).name).toBe('Project first');add('second',known);expect(nameFor(db,known)).toEqual(none);
  expect(nameFor(db,'0x4445aacacc2de174b77b37eb27529ce0b36bc580')).toEqual({name:'PerpSettlement',level:'contract',source:null});
  // Two contracts of one company keep apart by the names in its own registry on Arc.
  const WIREX='https://docs.wirexapp.com/docs/retail-environments';
  expect(nameFor(db,'0x03a13352ef67977d1601ec1276e9bc27c0ee7b75')).toEqual({name:'Wirex (AnimusSettler)',level:'verified',source:WIREX});
  expect(nameFor(db,'0xc1db5b459bbaf9aedb52e71937566856fee67c4a')).toEqual({name:'Wirex (FundsManagement)',level:'verified',source:WIREX});
  expect(nameFor(db,'0x4857db576ee0e45f10525ec59527bfd10beec60b')).toMatchObject({name:'Aero',level:'verified'});
  expect(nameFor(db,'0x77905f095fa62fc472e56f17bdc039dc764c1595')).toMatchObject({name:'Astock',level:'verified'});
});

test('the count lets other work run between stretches',async()=>{
  const one=city({from:MIDNIGHT,to:MIDNIGHT+DAY,stretch:50,txs:{[MIDNIGHT]:[sent(A)],[MIDNIGHT+12*HOUR]:[sent(A)],[MIDNIGHT+23*HOUR]:[sent(A)]}});
  let turns=0,done=false;const wait=()=>{if(!done){turns++;setImmediate(wait);}};
  const counting=one.reader.targets(MIDNIGHT,MIDNIGHT+DAY).then(found=>{done=true;return found;});setImmediate(wait);
  expect(await counting).toEqual(new Map([[A,3]]));expect(turns).toBeGreaterThan(1);
});
