import {afterAll,expect,spyOn,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import express from 'express';
import {mkdtempSync,rmSync} from 'node:fs';
import type {Server} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {LiveTx} from '../src/chain-explorer';
import type {CityAnswer,CityFollowing,CityGuest,CityHome} from '../src/city/contract';
import {toldAmounts,type RecordPage} from '../src/tx-filter';
import {initArcMovements} from './arcMovements';
import {initMethodNames} from './arcMethodNames';
import {openRecord,openRecordReader,type RecordReader} from './arcRecord';
import {createArcRecordRoutes} from './arcRecordRoutes';
import {createPublicLiveGuard} from './arcWalletRateLimit';
import {PROJECTS} from './cityNames';
import {cityOpens,createCityRoutes} from './cityRoutes';
import live from './fixtures/arc-live-20261222.json';
import {initProjectAddresses} from './projectAddresses';

const folder=mkdtempSync(join(tmpdir(),'carpan-city-api-')),closing:(()=>Promise<void>|void)[]=[];let files=0;
afterAll(async()=>{for(const close of closing)await close();rmSync(folder,{recursive:true,force:true});});
const START=Date.UTC(2026,11,29,10)/1000,A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const sent=(n:number)=>({hash:hash(n),from:A,to:B,created:null,ok:true,selector:null,value:(BigInt(n)*10n**18n).toString(),gasUsed:'1',gasLimit:'1',gasPrice:'1',nonce:n,movements:[]});

async function city(options:{limit?:number;break?:(reader:RecordReader)=>RecordReader;totalOf?:(address:string)=>Promise<number|null>}={}){
  const file=join(folder,`c${files++}.sqlite`),db=new Database(':memory:');initProjectAddresses(db);initArcMovements(db);initMethodNames(db);
  db.run('CREATE TABLE projects(id TEXT,name TEXT,official_domain TEXT,status TEXT,is_demo INTEGER)');
  db.run('CREATE TABLE users(id TEXT,wallet_address TEXT,wallet_verified_at TEXT)');
  db.run('CREATE TABLE arc_contract_watches(user_id TEXT,chain_id INTEGER,contract_address TEXT,followed_at TEXT)');
  let now=START*1000,summaries=0,counts=0;
  const own=createCityRoutes(db,{file,clock:()=>now,...(options.totalOf?{totalOf:options.totalOf}:{}),userOf:req=>String(req.get('x-user')||'')||null,read:path=>{const real=openRecordReader(path);if(!real)return null;const counted:RecordReader={...real,recent:(...args)=>{summaries++;return real.recent(...args);},countOf:address=>{counts++;return real.countOf(address);}};return options.break?options.break(counted):counted;}});
  const app=express();app.set('trust proxy',true);app.use(createPublicLiveGuard({limit:options.limit||1000}));app.use('/arc/city',own.router);app.use('/arc/transactions',createArcRecordRoutes(db,{file,clock:()=>now,userOf:()=>null,rpc:async()=>[]}));
  const server=await new Promise<Server>(done=>{const item=app.listen(0,'127.0.0.1',()=>done(item));}),base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
  const get=async(query='',headers:Record<string,string>={},method='GET')=>{const response=await fetch(`${base}/arc/city${query}`,{method,headers:{'x-forwarded-for':'10.0.0.1',...headers}}),text=await response.text();return {status:response.status,headers:response.headers,body:(text?JSON.parse(text):null) as CityAnswer&{code?:string}};};
  // A record that stopped long ago makes both routes let go of the file, which Windows needs before it can be deleted.
  closing.push(async()=>{now+=3600_000;await get();await fetch(`${base}/arc/transactions`);server.close();db.close();});
  const following=async(user='',query='')=>{const response=await fetch(`${base}/arc/city/following${query}`,{headers:{'x-forwarded-for':'10.0.0.1',...(user?{'x-user':user}:{})}});return {status:response.status,headers:response.headers,body:await response.json() as CityFollowing};};
  const home=async(user='',query='')=>{const response=await fetch(`${base}/arc/city/home${query}`,{headers:{'x-forwarded-for':'10.0.0.1',...(user?{'x-user':user}:{})}});return {status:response.status,headers:response.headers,body:await response.json() as CityHome};};
  const building=async(query='')=>{const response=await fetch(`${base}/arc/city/building${query}`,{headers:{'x-forwarded-for':'10.0.0.1'}});return {status:response.status,headers:response.headers,body:await response.json() as CityGuest&{code?:string}};};
  return {db,file,base,get,following,home,building,counts:()=>counts,refresh:own.refresh,summaries:()=>summaries,pass:(ms:number)=>{now+=ms;}};
}
const recorded=(file:string)=>{const store=openRecord(file);closing.unshift(()=>store.close());return store;};

test('a hundred readers at once cost one summary',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-3,txs:[sent(1)]},{});
  const answers=await Promise.all(Array.from({length:100},()=>one.get()));
  expect(answers.every(item=>item.status===200&&item.body.events.length===1)).toBe(true);expect(one.summaries()).toBe(1);expect(answers[0].headers.get('cache-control')).toBe('no-store');
  one.pass(4900);await one.get();expect(one.summaries()).toBe(1);
  one.pass(100);await one.get();expect(one.summaries()).toBe(2);
});

test('fifty vehicles equal the Terminal rows',async()=>{
  const one=await city(),store=recorded(one.file),real=(live as unknown as {transactions:LiveTx[]}).transactions.filter(tx=>tx.ok!==null).slice(0,80);
  real.forEach((tx,i)=>store.add({number:100+i,at:START-60+Math.floor(i/2)+1,txs:[{hash:tx.hash,from:tx.from,to:tx.to,created:tx.created,ok:tx.ok,selector:tx.selector,value:tx.value,gasUsed:tx.gasUsed||'1',gasLimit:'1',gasPrice:tx.gasPrice||'1',nonce:i,movements:tx.movements||[]}]},{}));
  const events=(await one.get()).body.events.slice(-50),rows=new Map(((await (await fetch(`${one.base}/arc/transactions`)).json()) as RecordPage).items.map(item=>[item.hash,item]));
  expect(events).toHaveLength(50);
  for(const event of events){
    const row=rows.get(event.hash)!;expect([event.block,event.at,event.to]).toEqual([row.block,Date.parse(row.timestamp!)/1000,row.to||row.created]);expect(event.say==='failed').toBe(row.ok===false);
    if(event.units){const told=toldAmounts(row);expect(event.units).toBe(event.coin==='USDC'?told.usdc:told.eurc);}
  }
  expect(events.some(event=>event.units>0)).toBe(true);
});

test('without a record the buildings still come',async()=>{
  const one=await city(),{status,body}=await one.get();
  expect(status).toBe(200);expect(body).toMatchObject({head:null,age:null,events:[],counted:null});expect(body.buildings).toHaveLength(10);expect(body.buildings[2]).toMatchObject({slot:2,name:'Circle Gateway',level:'verified',count:null});
  expect(await one.refresh()).toBe(false);
});

test('a failed reading is not kept',async()=>{
  let broken=true;const quiet=spyOn(console,'error').mockImplementation(()=>{});
  try{
    const one=await city({break:reader=>({...reader,recent:(...args)=>{if(broken){broken=false;throw new Error('disk');}return reader.recent(...args);}})}),store=recorded(one.file);store.add({number:10,at:START,txs:[sent(1)]},{});
    expect((await one.get()).body).toMatchObject({head:null,age:null,events:[]});one.pass(5000);
    expect((await one.get()).body).toMatchObject({head:{block:10,at:START},events:[{hash:hash(1)}]});
  }finally{quiet.mockRestore();}
});

test('age comes from the server clock',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-37,txs:[]},{});
  expect((await one.get()).body).toMatchObject({head:{block:10,at:START-37},age:37,events:[]});
  // The summary is shared for a while; its age is not.
  one.pass(4000);expect((await one.get()).body.age).toBe(41);expect(one.summaries()).toBe(1);
});

test('the list of the day reaches the answer',async()=>{
  const one=await city(),store=recorded(one.file);for(let i=0;i<=4;i++)store.add({number:10+i,at:START-4*3600+i*3600,txs:[sent(i+1)]},{});
  expect(await one.refresh()).toBe(true);const {body}=await one.get();
  expect(body.counted).toEqual({from:START-4*3600,to:START});expect(body.buildings.at(-1)).toEqual({slot:10,address:B,name:null,level:'address',source:null,count:5});
});

test('only the first request of a page counts as an opening',async()=>{
  const one=await city(),today='2026-12-29';
  await one.get('?open=1');expect(cityOpens(one.db,1,START*1000)).toEqual([{day:today,opens:1,home:0}]);
  await one.get();await one.get('?open=1',{'user-agent':'Googlebot/2.1'});await one.get('?open=1',{},'HEAD');expect(cityOpens(one.db,1,START*1000)).toEqual([{day:today,opens:1,home:0}]);
  expect((one.db.query('PRAGMA table_info(city_opens)').all() as {name:string}[]).map(item=>item.name)).toEqual(['day','opens']);
  one.db.run("INSERT INTO city_opens VALUES('2026-09-30',7),('2026-10-01',8)");await one.get('?open=1');
  expect(one.db.query('SELECT day,opens FROM city_opens ORDER BY day').all()).toEqual([{day:'2026-10-01',opens:8},{day:today,opens:2}]);
  expect(cityOpens(one.db,3,START*1000)).toEqual([{day:'2026-12-27',opens:0,home:0},{day:'2026-12-28',opens:0,home:0},{day:today,opens:2,home:0}]);
});

test('the home page has a count of its own',async()=>{
  const one=await city(),today='2026-12-29',table="SELECT day,opens FROM city_home_opens ORDER BY day";
  await one.get('?open=0');await one.get('?open=0');await one.get('?open=1');await one.get();
  await one.get('?open=0',{'user-agent':'Googlebot/2.1'});await one.get('?open=0',{},'HEAD');
  expect(cityOpens(one.db,1,START*1000)).toEqual([{day:today,opens:1,home:2}]);
  // A number for a day, and nothing about who came.
  expect((one.db.query('PRAGMA table_info(city_home_opens)').all() as {name:string}[]).map(item=>item.name)).toEqual(['day','opens']);
  one.db.run("INSERT INTO city_home_opens VALUES('2026-09-30',7),('2026-10-01',8)");await one.get('?open=0');
  expect(one.db.query(table).all()).toEqual([{day:'2026-10-01',opens:8},{day:today,opens:3}]);
});

test('an unknown query is refused',async()=>{
  const one=await city();for(const query of ['?open=2','?open=','?x=1','?open=1&x=1','?open=0&x=1','?open=1&open=1','?open=0&open=1'])expect((await one.get(query)).status).toBe(400);
  expect(cityOpens(one.db,1,START*1000)[0]).toMatchObject({opens:0,home:0});
});

test('the live guard covers the city',async()=>{
  const one=await city({limit:1});expect((await one.get()).status).toBe(200);expect(await one.get()).toMatchObject({status:429,body:{code:'live_rate_limited'}});
  expect((await one.get('',{'x-forwarded-for':'10.0.0.2'})).status).toBe(200);
});

test('followed buildings are told to their owner only',async()=>{
  const one=await city(),follow=(user:string,chain:number,address:string,at:string)=>one.db.run('INSERT INTO arc_contract_watches VALUES(?,?,?,?)',[user,chain,address,at]);
  follow('alice',5042,A,'2026-12-01');follow('alice',5042,B.toUpperCase().replace('0X','0x'),'2026-12-02');follow('alice',1,'0x'+'c3'.repeat(20),'2026-12-03');follow('bob',5042,'0x'+'d4'.repeat(20),'2026-12-01');
  const alice=await one.following('alice');expect(alice.status).toBe(200);expect(alice.body).toEqual({addresses:[B,A]});expect(alice.headers.get('cache-control')).toBe('private, no-store');expect(alice.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  // Nobody is signed in: an empty list, not an error that the browser would write down.
  const guest=await one.following();expect([guest.status,guest.body,guest.headers.get('cache-control')]).toEqual([200,{addresses:[]},'private, no-store']);
  expect((await one.following('alice','?open=1')).status).toBe(400);expect(cityOpens(one.db,1,START*1000)[0].opens).toBe(0);
  // What everybody gets does not change with who asks.
  expect((await one.get('',{'x-user':'alice'})).body).toEqual((await one.get()).body);expect(JSON.stringify((await one.get('',{'x-user':'alice'})).body)).not.toContain(A);
});

test('the live guard covers the followed buildings',async()=>{const one=await city({limit:1});expect((await one.following('alice')).status).toBe(200);expect((await one.following('alice')).status).toBe(429);});

const NOBODY={address:null,count:null,counted:null,events:[]},owner=(one:{db:Database},user:string,address:string|null,verified:string|null='2026-12-01')=>one.db.run('INSERT INTO users VALUES(?,?,?)',[user,address,verified]);
test('a house is told to its owner only, and only for a proven wallet',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-3600,txs:[sent(1)]},{});store.add({number:11,at:START-3,txs:[sent(2),{...sent(3),from:'0x'+'c3'.repeat(20),to:'0x'+'d4'.repeat(20)}]},{});
  owner(one,'alice',B.toUpperCase().replace('0X','0x'));owner(one,'bob',A);owner(one,'carol',A,null);owner(one,'dave',null);owner(one,'erin','not an address');
  const alice=await one.home('alice');expect([alice.status,alice.headers.get('cache-control'),alice.headers.get('x-robots-tag')]).toEqual([200,'private, no-store','noindex, nofollow']);
  expect(alice.body).toEqual({address:B,count:2,counted:{from:START-3600,to:START-3},events:[{hash:hash(2),way:'in',coin:'USDC',units:2_000_000,other:A}]});
  expect((await one.home('bob')).body).toMatchObject({address:A,count:2,events:[{hash:hash(2),way:'out',other:B}]});
  for(const user of ['','carol','dave','erin','nobody'])expect([user,(await one.home(user)).body]).toEqual([user,NOBODY]);
  expect((await one.home('alice','?open=1')).status).toBe(400);
  // What everybody gets does not change with who asks.
  expect(JSON.stringify((await one.get('',{'x-user':'bob'})).body)).toBe(JSON.stringify((await one.get()).body));
});

test('a hundred looks at a house read the record once',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-3,txs:[sent(1)]},{});owner(one,'alice',B);
  await Promise.all(Array.from({length:100},()=>one.home('alice')));expect([one.summaries(),one.counts()]).toEqual([1,1]);
  store.add({number:11,at:START+2,txs:[sent(2)]},{});one.pass(5000);expect((await one.home('alice')).body).toMatchObject({count:2,events:[{hash:hash(1)},{hash:hash(2)}]});expect([one.summaries(),one.counts()]).toEqual([2,2]);
});

test('without a record, or with one that stopped, the house stands without a number',async()=>{
  const quiet=spyOn(console,'error').mockImplementation(()=>{});
  try{
    const empty=await city();owner(empty,'alice',B);expect((await empty.home('alice')).body).toEqual({...NOBODY,address:B});
    const old=await city(),store=recorded(old.file);store.add({number:10,at:START-700,txs:[sent(1)]},{});owner(old,'alice',B);expect((await old.home('alice')).body).toEqual({...NOBODY,address:B});
    const broken=await city({break:reader=>({...reader,countOf:()=>{throw new Error('disk');}})}),other=recorded(broken.file);other.add({number:10,at:START,txs:[sent(1)]},{});owner(broken,'alice',B);
    const {status,body}=await broken.home('alice');expect([status,body.address,body.count,body.counted]).toEqual([200,B,null,null]);
  }finally{quiet.mockRestore();}
});

test('the live guard covers the house, also when it is asked about a time',async()=>{for(const query of ['','?since=1']){const one=await city({limit:1});expect((await one.home('',query)).status).toBe(200);expect((await one.home('',query)).status).toBe(429);}});

const EMPTY={count:0,usdc:0,eurc:0};
test('whoever comes back is told what came since the last look, without the minute that the city still shows',async()=>{
  const one=await city(),store=recorded(one.file);owner(one,'alice',B);owner(one,'bob',A);
  [[7200,1],[3600,2],[3000,3],[61,4],[59,5]].forEach(([ago,n],i)=>store.add({number:10+i,at:START-ago,txs:[sent(n)]},{}));store.add({number:15,at:START,txs:[]},{});
  const away=async(user:string,since:number)=>(await one.home(user,`?since=${since}`)).body.away;
  // Twenty seconds before the last look the city had not shown yet.
  expect(await away('alice',START-3580)).toEqual({since:START-3580,in:{count:2,usdc:7_000_000,eurc:0},out:EMPTY,newest:[{hash:hash(4),coin:'USDC',units:4_000_000,other:A,at:START-61},{hash:hash(3),coin:'USDC',units:3_000_000,other:A,at:START-3000}]});
  expect((await away('alice',START-3581))!.in.count).toBe(3);expect(await away('bob',START-3580)).toMatchObject({in:EMPTY,out:{count:2,usdc:7_000_000},newest:[]});
  // A look before the record began, or none at all: everything that is known, and no word about when.
  for(const since of [0,START-7200])expect(await away('alice',since)).toMatchObject({since:null,in:{count:4,usdc:10_000_000},newest:[{hash:hash(4)},{hash:hash(3)},{hash:hash(2)}]});
  for(const since of [START,START+9999])expect((await away('alice',since))!.in).toEqual(EMPTY);
  // Nobody else's answer has it, and the usual question does not either.
  expect((await one.home('alice')).body).not.toHaveProperty('away');expect((await one.home('',`?since=${START-3580}`)).body).toEqual(NOBODY);
  for(const query of ['?since=','?since=-1','?since=1.5','?since=x','?since=1&since=2','?since=12345678901','?since=1&open=1'])expect([query,(await one.home('alice',query)).status]).toEqual([query,400]);
});

test('what came is not added up for a program with a thousand transactions, nor without a record',async()=>{
  const busy=await city(),store=recorded(busy.file);owner(busy,'alice',B);const many=(n:number,from:number)=>Array.from({length:n},(_,i)=>sent(from+i));
  store.add({number:10,at:START-600,txs:many(1000,1)},{});store.add({number:11,at:START,txs:[]},{});const began=performance.now();expect((await busy.home('alice','?since=0')).body.away!.in.count).toBe(1000);expect(performance.now()-began).toBeLessThan(1500);
  store.add({number:12,at:START+60,txs:many(1,2000)},{});store.add({number:13,at:START+200,txs:[]},{});busy.pass(5000);expect((await busy.home('alice','?since=0')).body).toMatchObject({address:B,count:1001,away:null});
  const empty=await city();owner(empty,'alice',B);expect((await empty.home('alice','?since=0')).body).toEqual({...NOBODY,address:B,away:null});
  const quiet=spyOn(console,'error').mockImplementation(()=>{});
  try{const broken=await city({break:reader=>({...reader,ownOf:()=>{throw new Error('disk');}})}),other=recorded(broken.file);other.add({number:10,at:START,txs:[sent(1)]},{});owner(broken,'alice',B);const {status,body}=await broken.home('alice','?since=0');expect([status,body.count,body.away]).toEqual([200,1,null]);}finally{quiet.mockRestore();}
});

/* The building of a searched address. */
const UNKNOWN={address:B,name:null,level:'address',source:null,count:null,counted:null} as const;
test('any address can be asked about, with its own span and no made-up name',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-3,txs:[sent(1),sent(2)]},{});
  const {status,headers,body}=await one.building(`?address=${B.toUpperCase().replace('0X','0x')}`);
  expect(status).toBe(200);expect(headers.get('cache-control')).toBe('no-store');expect(headers.get('x-robots-tag')).toContain('noindex');
  expect(body).toEqual({address:B,name:null,level:'address',source:null,count:2,counted:{from:START-3,to:START-3}});
  expect((await one.building('?address=0x'+'c3'.repeat(20))).body.count).toBe(0);
  // What everybody gets does not learn who was searched for.
  expect(JSON.stringify((await one.get()).body.buildings)).not.toContain(B);
});
test('a name comes only from the list of the city',async()=>{expect((await (await city()).building('?address=0x3600000000000000000000000000000000000000')).body).toMatchObject({name:'USDC',level:'verified'});});
test('without a record, or with one that cannot be read, there is an address and no number',async()=>{
  const quiet=spyOn(console,'error').mockImplementation(()=>{});
  try{
    expect((await (await city()).building(`?address=${B}`)).body).toEqual(UNKNOWN);
    const broken=await city({break:reader=>({...reader,countOf:()=>{throw new Error('disk');}})}),store=recorded(broken.file);store.add({number:10,at:START,txs:[sent(1)]},{});expect(await broken.building(`?address=${B}`)).toMatchObject({status:200,body:UNKNOWN});
  }finally{quiet.mockRestore();}
});
test('a hundred questions about one address read the record once',async()=>{
  const one=await city(),store=recorded(one.file);store.add({number:10,at:START-3,txs:[sent(1)]},{});
  const answers=await Promise.all(Array.from({length:100},()=>one.building(`?address=${B}`)));expect(answers.every(item=>item.body.count===1)).toBe(true);expect([one.summaries(),one.counts()]).toEqual([1,1]);
});
test('anything but one whole address is refused',async()=>{
  const one=await city();for(const query of ['','?address=','?address=0x12',`?address=${B}0`,`?address=${A}&address=${B}`,`?address=${A}&x=1`,`?address[]=${A}`])expect([query,await one.building(query)]).toMatchObject([query,{status:400,body:{code:'invalid_query'}}]);
  expect(one.counts()).toBe(0);
});
test('the live guard covers the question about a building',async()=>{const one=await city({limit:1});expect((await one.building(`?address=${B}`)).status).toBe(200);expect(await one.building(`?address=${B}`)).toMatchObject({status:429,body:{code:'live_rate_limited'}});});

test('the building of a known project has its name, its source and all its transactions',async()=>{
  const asked:string[]=[],one=await city({totalOf:async address=>{asked.push(address);return 49;}}),store=recorded(one.file);store.add({number:10,at:START-3,txs:[sent(1)]},{});
  const [address,{name,source}]=Object.entries(PROJECTS)[0],{body}=await one.building(`?address=0x${address.slice(2).toUpperCase()}`);
  expect(body).toMatchObject({address,name,source,level:'verified',count:0,total:49});expect(asked).toEqual([address]);
  // What a reader searches for is told to nobody else.
  const other=(await one.building(`?address=${B}`)).body;expect(other).toMatchObject({address:B,name:null,level:'address',count:1});expect(other).not.toHaveProperty('total');
  const silent=await city({totalOf:async()=>{throw new Error('closed');}});expect((await silent.building(`?address=${address}`)).body).toMatchObject({name,total:null});expect(asked).toEqual([address]);
});
test('a database that cannot be read ends one answer, not the whole service',async()=>{
  const loose:unknown[]=[],note=(error:unknown)=>{loose.push(error);},quiet=spyOn(console,'error').mockImplementation(()=>{});process.on('unhandledRejection',note);
  try{
    const one=await city({totalOf:async()=>49});one.db.run('DROP TABLE project_addresses');
    for(const address of [Object.keys(PROJECTS)[0],B])expect((await fetch(`${one.base}/arc/city/building?address=${address}`,{signal:AbortSignal.timeout(2000)})).status).toBe(500);
    expect(loose).toEqual([]);
  }finally{process.off('unhandledRejection',note);quiet.mockRestore();}
});
