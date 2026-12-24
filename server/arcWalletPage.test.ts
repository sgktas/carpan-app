import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Database} from 'bun:sqlite';
import {getAddress} from 'viem';
import {ARC_USDC} from '../src/arc-wallet';
import {ARC_ASSETS} from '../src/arc-asset-transfers';

const folder=mkdtempSync(join(tmpdir(),'carpan-wallet-page-'));
process.env.REFBRIDGE_DB_PATH=join(folder,'wallet-page.sqlite');
process.env.REFVOX_AUTH_MODE='demo';
process.env.NODE_ENV='test';
delete process.env.BLOCKSCOUT_PRO_API_KEY;

const [EURC,CIRBTC]=ARC_ASSETS.map(asset=>asset.address);
const padded=(value:bigint)=>`0x${value.toString(16).padStart(64,'0')}`;
/** A stand-in for the Arc node: the real client talks to it over HTTP. */
const node={chain:'0x13b2',block:900,held:{[ARC_USDC]:12_500_000n,[EURC]:3_000_000n,[CIRBTC]:0n} as Record<string,bigint|null>,calls:[] as {method:string;block?:string;to?:string}[]};
const rpc=Bun.serve({port:0,hostname:'127.0.0.1',async fetch(request){
  type Call={id:number;method:string;params:[{to:string},string]};
  const body=await request.json() as Call|Call[];
  const answer=({id,method,params}:Call)=>{
    const to=method==='eth_call'?params[0].to.toLowerCase():undefined;
    node.calls.push({method,...to?{to,block:params[1]}:{}});
    if(method==='eth_chainId')return {jsonrpc:'2.0',id,result:node.chain};
    if(method==='eth_getBlockByNumber')return {jsonrpc:'2.0',id,result:{number:`0x${node.block.toString(16)}`,timestamp:`0x${(Date.UTC(2026,11,24,10)/1000).toString(16)}`,transactions:[],hash:padded(1n),parentHash:padded(0n)}};
    const held=to?node.held[to]:null;
    return held===null||held===undefined?{jsonrpc:'2.0',id,error:{code:-32000,message:'offline'}}:{jsonrpc:'2.0',id,result:padded(held)};
  };
  return Response.json(Array.isArray(body)?body.map(answer):answer(body));
}});
process.env.ARC_MAINNET_RPC_URL=`http://127.0.0.1:${rpc.port}`;

const {app}=await import('./index');
const {db}=await import('./sqliteDb');
const {createSession}=await import('./auth');
const {explorerRequestCost,setExplorerFetchForTests}=await import('./explorerBudget');
const {initWalletVisits,recordWalletVisit}=await import('./arcWalletPage');
const alice=`refbridge_session=${createSession('user_demo')}`,bob=`refbridge_session=${createSession('user_founder')}`;
/** Every request to the paid source, so that a page's price can be counted. */
const paid:string[]=[];
let rows:unknown[]=[],more:Record<string,unknown>|null=null;
setExplorerFetchForTests(async url=>{paid.push(url);return Response.json({items:rows,next_page_params:more});});
let server:ReturnType<typeof app.listen>,base:string;
beforeAll(async()=>{
  server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const info=server.address();if(!info||typeof info==='string')throw new Error('No test port');base=`http://127.0.0.1:${info.port}`;
});
afterAll(async()=>{
  setExplorerFetchForTests(null);rpc.stop(true);
  if(server?.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));
  db.close();rmSync(folder,{recursive:true,force:true});
});
const request=(path:string,cookie='',method='GET',body?:unknown)=>fetch(base+path,{method,headers:{cookie,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const wallet=(digit:string)=>`0x${digit.repeat(40)}`;

test('the three balances come from the node at one block and cost nothing',async()=>{
  node.calls=[];paid.length=0;
  const response=await request(`/arc/wallets/${wallet('a')}/balances`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({address:wallet('a'),block:900,timestamp:'2026-12-24T10:00:00.000Z',balances:[
    {token:ARC_USDC,symbol:'USDC',decimals:6,raw:'12500000'},{token:EURC,symbol:'EURC',decimals:6,raw:'3000000'},{token:CIRBTC,symbol:'cirBTC',decimals:8,raw:'0'}]});
  const reads=node.calls.filter(call=>call.method==='eth_call');
  expect(reads.map(call=>call.to).sort()).toEqual([ARC_USDC,EURC,CIRBTC].sort());
  expect(new Set(reads.map(call=>call.block))).toEqual(new Set(['0x384']));
  expect(paid).toEqual([]);
});
test('a second look within seconds asks the node nothing',async()=>{
  await request(`/arc/wallets/${wallet('b')}/balances`);node.calls=[];
  expect((await request(`/arc/wallets/${getAddress(wallet('b'))}/balances`)).status).toBe(200);
  expect(node.calls).toEqual([]);
});
test('a balance that could not be read is unknown, not zero, and is not kept',async()=>{
  node.held[EURC]=null;
  const read=async()=>(await (await request(`/arc/wallets/${wallet('c')}/balances`)).json()).balances.map((row:{raw:string|null})=>row.raw);
  expect(await read()).toEqual(['12500000',null,'0']);
  node.held[EURC]=3_000_000n;
  expect(await read()).toEqual(['12500000','3000000','0']);
});
test('a silent node and another network are failures',async()=>{
  const held={...node.held};for(const token of Object.keys(node.held))node.held[token]=null;
  expect((await request(`/arc/wallets/${wallet('d')}/balances`)).status).toBe(503);
  Object.assign(node.held,held);node.chain='0x1';
  expect((await request(`/arc/wallets/${wallet('d')}/balances`)).status).toBe(503);
  node.chain='0x13b2';
  expect((await request(`/arc/wallets/${wallet('d')}/balances`)).status).toBe(200);
  expect((await request('/arc/wallets/invalid/balances')).status).toBe(400);
});

const transfer=(index:number)=>({transaction_hash:`0x${String(index).padStart(64,'0')}`,log_index:index,block_number:800-index,timestamp:'2026-12-24T09:00:00.000000Z',
  from:{hash:wallet('e')},to:{hash:wallet('1')},token:{address_hash:ARC_USDC,symbol:'USDC',decimals:'6',type:'ERC-20'},total:{value:'1000000',decimals:'6'}});
test('opening the page costs one read of 30 credits; other tokens cost 20 and are read apart',async()=>{
  paid.length=0;rows=Array.from({length:50},(_,index)=>transfer(index));more={block_number:700,index:3};
  await request(`/arc/wallets/${wallet('1')}/balances`,alice);
  const list=await (await request(`/arc/wallets/${wallet('1')}/transfers?token=all`,alice)).json();
  await request(`/arc/wallets/${wallet('1')}/visit`,alice,'POST',{block:list.items[0].block});
  expect(list.items).toHaveLength(50);
  expect(paid.map(url=>explorerRequestCost(url))).toEqual([30]);
  expect(new URL(paid[0]).pathname).toEndWith('/token-transfers');
  paid.length=0;rows=[];more=null;
  await request(`/onchain/networks/5042/data?kind=balances&address=${wallet('1')}&type=ERC-20`,alice);
  expect(paid.map(url=>explorerRequestCost(url))).toEqual([20]);
});

const at=(time:string)=>Date.parse(`2026-12-24T${time}:00Z`);
function fresh(){const memory=new Database(':memory:');initWalletVisits(memory);return {memory,visit:(time:string,block:number|null,user='alice',address=wallet('2'))=>recordWalletVisit(memory,user,address,block,at(time)).previous};}
test('the first look has nothing to compare with; a later one is told what was seen before',()=>{
  const {visit}=fresh();
  expect(visit('10:00',100)).toBeNull();
  expect(visit('12:00',150)).toEqual({at:'2026-12-24T10:00:00.000Z',block:100});
  expect(visit('15:00',190)).toEqual({at:'2026-12-24T12:00:00.000Z',block:150});
});
test('looking again within 30 minutes keeps the mark',()=>{
  const {visit}=fresh();visit('10:00',100);
  const mark={at:'2026-12-24T10:00:00.000Z',block:100};
  expect(visit('12:00',150)).toEqual(mark);
  expect(visit('12:29',160)).toEqual(mark);
  expect(visit('12:58',170)).toEqual(mark);
  // The visit ended at 12:58, having shown up to block 170.
  expect(visit('13:29',200)).toEqual({at:'2026-12-24T12:58:00.000Z',block:170});
});
test('a first visit that is refreshed is still the first visit',()=>{
  const {visit}=fresh();expect(visit('10:00',100)).toBeNull();expect(visit('10:20',120)).toBeNull();
  expect(visit('11:00',130)).toEqual({at:'2026-12-24T10:20:00.000Z',block:120});
});
test('an older list does not move the mark back, and an empty wallet has a mark too',()=>{
  const {visit}=fresh();visit('10:00',100);visit('12:00',90);
  expect(visit('14:00',150)).toEqual({at:'2026-12-24T12:00:00.000Z',block:100});
  const empty=fresh();expect(empty.visit('10:00',null)).toBeNull();
  expect(empty.visit('12:00',40)).toEqual({at:'2026-12-24T10:00:00.000Z',block:0});
});
test('accounts and addresses keep marks of their own, 50 for each account',()=>{
  const {memory,visit}=fresh();visit('10:00',100);
  expect(visit('12:00',100,'bob')).toBeNull();expect(visit('12:00',100,'alice',wallet('3'))).toBeNull();
  for(let index=0;index<60;index++)recordWalletVisit(memory,'alice',`0x${String(index).padStart(40,'0')}`,1,at('13:00')+index);
  const count=(user:string)=>(memory.query('SELECT count(*) AS n FROM arc_wallet_visits WHERE user_id=?').get(user) as {n:number}).n;
  expect(count('alice')).toBe(50);expect(count('bob')).toBe(1);
  // The oldest looks went first.
  expect(visit('16:00',100)).toBeNull();
});
test('a look is written only for a signed-in account, and only for its own',async()=>{
  const path=`/arc/wallets/${wallet('4')}/visit`;
  expect((await request(path,'','POST',{block:5})).status).toBe(401);
  for(const body of [{},{block:-1},{block:1.5},{block:'5'},{block:2**60}])expect((await request(path,alice,'POST',body)).status).toBe(400);
  expect((await request('/arc/wallets/invalid/visit',alice,'POST',{block:5})).status).toBe(400);
  const response=await request(path,alice,'POST',{block:5});
  expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');expect(await response.json()).toEqual({previous:null});
  db.run('UPDATE arc_wallet_visits SET seen_at=? WHERE user_id=?',[Date.now()-3_600_000,'user_demo']);
  expect((await (await request(path,alice,'POST',{block:9})).json()).previous).toMatchObject({block:5});
  expect(await (await request(path,bob,'POST',{block:9})).json()).toEqual({previous:null});
  expect((await request(path,alice,'POST',{block:null})).status).toBe(200);
});
