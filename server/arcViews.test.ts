import {afterAll,beforeAll,beforeEach,expect,test} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EMPTY_FILTER,filterFrom,filterQuery} from '../src/tx-filter';
import {LONGEST_NAME,MOST_VIEWS,READY_VIEWS,viewFilter,viewName,type SavedView} from '../src/saved-views';

const folder=mkdtempSync(join(tmpdir(),'carpan-views-'));
process.env.REFBRIDGE_DB_PATH=join(folder,'views.sqlite');
process.env.REFVOX_AUTH_MODE='demo';
process.env.NODE_ENV='test';
delete process.env.BLOCKSCOUT_PRO_API_KEY;

const {app}=await import('./index');
const {db}=await import('./sqliteDb');
const {createSession}=await import('./auth');
const {setExplorerFetchForTests}=await import('./explorerBudget');
const alice=`refbridge_session=${createSession('user_demo')}`,bob=`refbridge_session=${createSession('user_founder')}`,paid:string[]=[];
setExplorerFetchForTests(async url=>{paid.push(url);return Response.json({items:[]});});
let server:ReturnType<typeof app.listen>,base:string;
beforeAll(async()=>{
  server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
  const info=server.address();if(!info||typeof info==='string')throw new Error('No test port');base=`http://127.0.0.1:${info.port}`;
});
beforeEach(()=>{db.run('DELETE FROM arc_saved_views');});
afterAll(async()=>{
  setExplorerFetchForTests(null);
  if(server?.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));
  db.close();rmSync(folder,{recursive:true,force:true});
});
const request=(cookie:string,method='GET',path='',body?:unknown)=>fetch(`${base}/arc/views${path}`,{method,headers:{cookie,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const list=async(cookie:string)=>await (await request(cookie)).json() as SavedView[];
const save=async(cookie:string,name:unknown,filter:unknown)=>{const response=await request(cookie,'POST','',{name,filter});return {status:response.status,body:await response.json() as SavedView&{error?:string;code?:string}};};

test('the four ready views are the approved ones, each in the one spelling of a link',()=>{
  expect(READY_VIEWS.map(view=>view.label)).toEqual(['Büyük transferler','Başarısızlar','Yeni kontratlar','Köprüden gelenler']);
  expect(READY_VIEWS.map(view=>filterFrom(new URLSearchParams(view.filter)))).toEqual([
    {...EMPTY_FILTER,kinds:['transfer'],token:'0x3600000000000000000000000000000000000000',min:'10000'},
    {...EMPTY_FILTER,result:'failed'},{...EMPTY_FILTER,kinds:['create']},{...EMPTY_FILTER,kinds:['bridge']}]);
  for(const {filter} of READY_VIEWS)expect(viewFilter(filter)).toBe(filter);
});
test('a name is one line of 1 to 40 characters that can be seen',()=>{
  expect(viewName('  cirBTC \n takasları ')).toBe('cirBTC takasları');expect(viewName('a'.repeat(LONGEST_NAME))).toHaveLength(40);
  for(const bad of ['',' \t','\u200b\u200d','a'.repeat(41),undefined,null,5,['a'],{}])expect(viewName(bad)).toBeNull();
});
test('a filter is taken only in the spelling of a link, and never empty',()=>{
  expect(viewFilter('type=swap&token=cirbtc')).toBe('type=swap&token=cirbtc');expect(viewFilter('who=me')).toBe('who=me');
  for(const bad of ['','type=','type=nothing','token=cirbtc&type=swap','type=SWAP','result=failed&type=swap','type=swap&view=wallet','type=swap&q=a','?type=swap',`type=swap&x=${'a'.repeat(400)}`,undefined,null,7,{}])expect(viewFilter(bad)).toBeNull();
  // The longest filter that can be chosen still fits.
  const longest=filterQuery({result:'ok',kinds:['transfer','swap','bridge','call','approve','mint','create'],token:'0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1',min:'999999999999.123456',who:`0x${'a'.repeat(40)}`});
  expect(viewFilter(longest)).toBe(longest);
});

test('views need an account',async()=>{
  expect((await request('')).status).toBe(401);expect((await save('','Ad','type=swap')).status).toBe(401);expect((await request('','DELETE','/x')).status).toBe(401);
});
test('a saved view comes back in the order it was saved, is private and costs nothing',async()=>{
  paid.length=0;const first=await save(alice,' cirBTC  takasları ','type=swap&token=cirbtc');
  expect(first.status).toBe(200);expect(first.body).toEqual({id:expect.any(String),name:'cirBTC takasları',filter:'type=swap&token=cirbtc'});
  const second=await save(alice,'Benimkiler','who=me'),response=await request(alice);
  expect(response.headers.get('cache-control')).toContain('no-store');expect(await response.json()).toEqual([first.body,second.body]);expect(paid).toEqual([]);
});
test('accounts never see, change or delete each other’s views',async()=>{
  const own=(await save(alice,'Alice','type=swap')).body;expect(await list(bob)).toEqual([]);
  // The same filter is free for the other account, and a deletion reaches only one's own.
  const other=await save(bob,'Bob','type=swap');expect(other.status).toBe(200);
  expect((await request(bob,'DELETE',`/${own.id}`)).status).toBe(200);expect(await list(alice)).toEqual([own]);
  expect((await request(alice,'DELETE',`/${own.id}`)).status).toBe(200);expect(await list(alice)).toEqual([]);expect(await list(bob)).toEqual([other.body]);
});
test('a broken name or filter is refused and nothing is written',async()=>{
  for(const [name,filter] of [['','type=swap'],['a'.repeat(41),'type=swap'],[undefined,'type=swap'],['Ad',''],['Ad','type=SWAP'],['Ad',undefined]])expect((await save(alice,name,filter)).status).toBe(400);
  expect(await list(alice)).toEqual([]);
});
test('one filter is one view, the ready ones included',async()=>{
  await save(alice,'Bir','type=swap');expect(await save(alice,'İki','type=swap')).toMatchObject({status:409,body:{code:'view_exists'}});
  expect(await save(alice,'Kötüler','result=failed')).toMatchObject({status:409,body:{code:'view_exists'}});expect(await list(alice)).toHaveLength(1);
});
test('an account keeps at most 20 views; deleting one makes room, and other accounts are not affected',async()=>{
  for(let n=1;n<=MOST_VIEWS;n++)expect((await save(alice,`Görünüm ${n}`,`min=${n}`)).status).toBe(200);
  expect(await save(alice,'Fazla','min=21')).toMatchObject({status:409,body:{code:'views_full'}});expect(await list(alice)).toHaveLength(20);
  expect((await save(bob,'Bob','min=21')).status).toBe(200);
  await request(alice,'DELETE',`/${(await list(alice))[0].id}`);expect((await save(alice,'Fazla','min=21')).status).toBe(200);expect((await list(alice)).at(-1)!.name).toBe('Fazla');
});
