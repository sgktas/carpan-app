import {afterAll,beforeAll,beforeEach,expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {explorerData} from './chainExplorer';
import {initExplorerBudget,setExplorerFetchForTests} from './explorerBudget';
import {initMethodNames,lookupMethod} from './arcMethodNames';

const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0'),ADDRESS='0x'+'a1'.repeat(20);
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const real=globalThis.fetch,pace=process.env.BLOCKSCOUT_PUBLIC_INTERVAL_MS;
let answer:()=>Response,db:Database;
// The network list comes from its stored copy: nothing leaves this computer.
beforeAll(()=>{process.env.BLOCKSCOUT_PUBLIC_INTERVAL_MS='200';globalThis.fetch=(async()=>{throw new Error('offline');}) as unknown as typeof fetch;});
afterAll(()=>{globalThis.fetch=real;if(pace===undefined)delete process.env.BLOCKSCOUT_PUBLIC_INTERVAL_MS;else process.env.BLOCKSCOUT_PUBLIC_INTERVAL_MS=pace;setExplorerFetchForTests(null);});
beforeEach(()=>{db=new Database(':memory:');initExplorerBudget(db);initMethodNames(db);setExplorerFetchForTests(async()=>answer());});

test('a record the source does not know is not a source failure',async()=>{
  answer=()=>json({message:'Not found'},404);
  await expect(explorerData('5042',{kind:'tx',hash:hash(1)})).rejects.toMatchObject({status:404,message:'Kayıt bulunamadı.'});
  answer=()=>json({},500);
  await expect(explorerData('5042',{kind:'tx',hash:hash(2)})).rejects.toMatchObject({status:503});
  setExplorerFetchForTests(async()=>{throw new Error('offline');});
  await expect(explorerData('5042',{kind:'tx',hash:hash(3)})).rejects.toMatchObject({status:503});
});

test('a stored answer still wins over a source that lost the record',async()=>{
  answer=()=>json({hash:hash(4)});
  await explorerData('5042',{kind:'tx',hash:hash(4)},false,1);
  answer=()=>json({},404);await Bun.sleep(5);
  const again=await explorerData('5042',{kind:'tx',hash:hash(4)},false,2);
  expect(again.detail).toEqual({hash:hash(4)});expect(again.source).toContain('kayıtlı veri');
});

test('bare method codes arrive with the names we already know, on Arc only',async()=>{
  await lookupMethod('0x2f139e4f',hash(9),async()=>'execute_route');
  answer=()=>json({items:[{hash:hash(5),method:'0x2f139e4f'},{hash:hash(6),method:'0x00000001'},{hash:hash(7),method:'transfer'}],next_page_params:null});
  expect((await explorerData('5042',{kind:'transactions',address:ADDRESS})).methods).toEqual({'0x2f139e4f':'execute_route'});
  expect((await explorerData('8453',{kind:'transactions',address:ADDRESS})).methods).toBeUndefined();
  answer=()=>json({hash:hash(8),method:'0x2f139e4f'});
  expect((await explorerData('5042',{kind:'tx',hash:hash(8)})).methods).toEqual({'0x2f139e4f':'execute_route'});
});

test('a block the chain has not made is missing; a node that fails is an outage',async()=>{
  const offline=globalThis.fetch,node=(body:unknown)=>{globalThis.fetch=(async(url:string|URL|Request)=>{if(String(url).includes('rpc'))return json(body);throw new Error('offline');}) as unknown as typeof fetch;};
  try{
    node({jsonrpc:'2.0',id:1,result:null});
    await expect(explorerData('5042',{kind:'block',block:'999999999'})).rejects.toMatchObject({status:404,message:'Kayıt bulunamadı.'});
    node({jsonrpc:'2.0',id:1,error:{code:-32000,message:'busy'}});
    await expect(explorerData('5042',{kind:'block',block:'999999998'})).rejects.toMatchObject({status:503});
  }finally{globalThis.fetch=offline;}
});
