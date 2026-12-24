import {afterAll,beforeAll,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import express from 'express';
import {mkdtempSync,rmSync} from 'node:fs';
import type {Server} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {RecordPage} from '../src/tx-filter';
import {initArcMovements,type RpcCall} from './arcMovements';
import {initMethodNames} from './arcMethodNames';
import {openRecord,type RecordStore,type RecordTx} from './arcRecord';
import {createArcRecordRoutes} from './arcRecordRoutes';
import {createArcWalletReadGuard,createPublicLiveGuard,createRecordGuard} from './arcWalletRateLimit';

const folder=mkdtempSync(join(tmpdir(),'carpan-record-api-')),A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),T='0x'+'d4'.repeat(20),NAMELESS='0x'+'e6'.repeat(20);
const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const tx=(n:number,extra:Partial<RecordTx>={}):RecordTx=>({hash:hash(n),from:A,to:B,created:null,ok:true,selector:'0x12345678',value:'0',gasUsed:'1',gasLimit:'1',gasPrice:'1',nonce:0,movements:[],...extra});
const move=(token:string)=>({from:A,to:B,token,symbol:'',decimals:null,raw:'5000000',nftId:null,trusted:true});
let now=1_798_000_000_000,server:Server,base='',store:RecordStore,main:Database;const asked:string[]=[],file=join(folder,'record.sqlite');
const rpc:RpcCall=async calls=>{asked.push(...calls.map(call=>call.method));return calls.map(call=>(call.params[0] as {data:string}).data==='0x313ce567'?'0x'+'6'.padStart(64,'0'):'0x'+Buffer.from('NEW'.padEnd(32,'\0')).toString('hex'));};
beforeAll(async()=>{
  main=new Database(':memory:');initArcMovements(main);initMethodNames(main);
  main.exec('CREATE TABLE arc_contract_watches(user_id TEXT,chain_id INTEGER,contract_address TEXT)');
  main.query('INSERT INTO arc_contract_watches VALUES(?,?,?)').run('u1',5042,T);main.query('INSERT INTO arc_contract_watches VALUES(?,?,?)').run('u1',1,A);
  main.query('INSERT INTO arc_method_names VALUES(?,?,?)').run('0x12345678','claimRewards',now);main.query('INSERT INTO arc_token_meta VALUES(?,?,?,?)').run(T,'PNK',6,now);
  const app=express();app.set('trust proxy',true);
  app.use(createArcWalletReadGuard({limit:1}));app.use(createPublicLiveGuard({limit:1}));app.use(createRecordGuard({limit:40}));
  app.use('/arc/transactions',createArcRecordRoutes(main,{file,rpc,clock:()=>now,userOf:req=>req.get('x-user')||null}));
  await new Promise<void>(done=>{server=app.listen(0,'127.0.0.1',()=>done());});base=`http://127.0.0.1:${(server.address() as {port:number}).port}/arc/transactions`;
});
// A stopped record makes the route let go of the file, which Windows needs before it can be deleted.
afterAll(async()=>{now+=11*60_000;await get();server.close();store?.close();rmSync(folder,{recursive:true,force:true});});
let visitor=0;
const get=async(query='',headers:Record<string,string>={})=>{const response=await fetch(`${base}?${query}`,{headers:{'x-forwarded-for':`10.0.0.${++visitor}`,...headers}});return {status:response.status,headers:response.headers,body:await response.json() as RecordPage&{code?:string}};};
const names=(page:RecordPage)=>page.items.map(item=>Number(item.hash));

test('without a record it says so instead of showing an empty list',async()=>{
  expect(await get()).toMatchObject({status:503,body:{code:'record_unavailable'}});
  store=openRecord(file);now+=10_000;expect((await get()).status).toBe(503);
});

test('a page carries names, counts and the covered time, and is never cached outside',async()=>{
  const at=now/1000;store.add({number:10,at:at-1860,txs:[tx(1),tx(2,{ok:false})]},{});store.add({number:11,at,txs:[tx(3,{movements:[move(T)]}),tx(4,{to:T}),...Array.from({length:120},(_,i)=>tx(100+i))]},{});now+=10_000;
  const {status,headers,body}=await get();
  expect(status).toBe(200);expect(headers.get('cache-control')).toBe('private, no-store');expect(headers.get('x-robots-tag')).toBe('noindex, nofollow');
  expect(body.items).toHaveLength(100);expect(body).toMatchObject({matched:124,total:124,kinds:{call:123,transfer:1},coverage:{from:10,to:11}});expect(body.items[0].method).toBe('claimRewards');
  const second=(await get(`before=${body.next}`)).body;expect(second.items).toHaveLength(24);expect(second.next).toBeNull();
  expect(second.items.find(item=>item.hash===hash(3))!.movements![0]).toMatchObject({symbol:'PNK',decimals:6});
});

test('filters, the search box and names from the screen narrow the same list',async()=>{
  expect(names((await get('result=failed')).body)).toEqual([2]);expect(names((await get(`token=${T}`)).body)).toEqual([3]);expect(names((await get(`who=${T}`)).body)).toEqual([4]);
  expect(names((await get('q=pnk')).body)).toEqual([3]);expect((await get('q=claimrew')).body.matched).toBe(124);expect(names((await get('q=claimrew&result=failed')).body)).toEqual([2]);
  expect((await get('q=vault')).body.matched).toBe(0);expect(names((await get(`q=vault&names=${T}`)).body)).toEqual([4]);
});

test('the watchlist is read from the account and needs one',async()=>{
  expect(await get('who=watch')).toMatchObject({status:401});
  expect(names((await get('who=watch',{'x-user':'u1'})).body)).toEqual([4]);expect((await get('who=watch',{'x-user':'u2'})).body.matched).toBe(0);
});

test('a filter that cannot be read is refused, not ignored',async()=>{
  for(const query of ['type=foo','result=maybe','min=-1','token=doge','who=me','who=0x12','before=abc','before=1.5',`q=${'a'.repeat(101)}`,'names=abc',`names=${Array(60).fill(T).join(',')}`,'type=swap&type=call'])expect((await get(query)).status).toBe(400);
});

test('a token without a name is asked from the free node once and shown from then on',async()=>{
  store.add({number:12,at:now/1000,txs:[tx(5,{movements:[move(NAMELESS)]})]},{});now+=10_000;asked.length=0;
  expect((await get(`token=${NAMELESS}`)).body.items[0].movements![0]).toMatchObject({symbol:'',decimals:null});
  await Bun.sleep(20);now+=10_000;expect((await get(`token=${NAMELESS}`)).body.items[0].movements![0]).toMatchObject({symbol:'NEW',decimals:6});
  await Bun.sleep(5);expect(asked).toEqual(['eth_call','eth_call']);
});

test('it has a limit of its own and does not use up the paid or the live reads',async()=>{
  const ip={'x-forwarded-for':'10.9.9.9'};for(let i=0;i<40;i++)expect((await get('result=failed',ip)).status).toBe(200);
  const last=await get('result=failed',ip);expect(last).toMatchObject({status:429,body:{code:'record_rate_limited'}});expect(Number(last.headers.get('retry-after'))).toBeGreaterThan(0);
  for(const path of ['/arc/transfers','/arc/deployments'])expect((await fetch(base.replace('/arc/transactions',path),{headers:ip})).status).toBe(404);
});

test('a record that stopped is not shown as the present',async()=>{
  now+=11*60_000;expect(await get()).toMatchObject({status:503,body:{code:'record_unavailable'}});
  store.add({number:13,at:now/1000,txs:[]},{});now+=10_000;expect((await get()).status).toBe(200);
});
