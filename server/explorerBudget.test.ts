import {test,expect} from 'bun:test';
import {Database} from 'bun:sqlite';
import {ExplorerBudget,initExplorerBudget,explorerRequest,explorerRequestCost,explorerEndpoint,setExplorerFetchForTests,explorerFallbackReason,discoveryPolicy} from './explorerBudget';

test('endpoint attribution excludes addresses and query secrets; expensive endpoints reserve enough credits',()=>{
 const hash='0x'+'a'.repeat(64),url=`https://api.blockscout.com/5042/api/v2/transactions/${hash}/raw-trace?apikey=never-store-me`;
 expect(explorerEndpoint(url)).toBe('transactions/:id/raw-trace');expect(explorerRequestCost(url)).toBe(50);
 expect(explorerRequestCost(`https://api.blockscout.com/5042/api/v2/addresses/0x${'a'.repeat(40)}/token-transfers`)).toBe(30);
 expect(explorerRequestCost(`https://api.blockscout.com/5042/api/v2/addresses/0x${'a'.repeat(40)}/coin-balance-history`)).toBe(50);
 expect(explorerRequestCost(`https://api.blockscout.com/5042/api/v2/transactions/${hash}/internal-transactions`)).toBe(40);
 expect(explorerRequestCost('https://api.blockscout.com/5042/api/v2/tokens')).toBe(30);
 const db=new Database(':memory:'),budget=new ExplorerBudget(db,80,10,20);
 expect(budget.take(false,50,'research',explorerEndpoint(url))).toBe(true);
 expect(budget.take(true,50,'alerts','addresses/:id/token-transfers')).toBe(false);
 expect(budget.take(true,20,'alerts','addresses/:id/token-transfers')).toBe(true);
 const s=budget.status();expect(s.credits).toBe(70);expect(s.background_credits).toBe(20);expect(s.unattributedProCalls).toBe(0);
 expect(s.breakdown.map(row=>row.estimated_credits)).toEqual([50,20]);expect(JSON.stringify(s.breakdown)).not.toContain('never-store-me');expect(JSON.stringify(s.breakdown)).not.toContain(hash);db.close();
});
test('new attribution never invents a breakdown for past calls and reports only the local reset',()=>{
 const db=new Database(':memory:'),budget=new ExplorerBudget(db);budget.take();budget.take(false,20,'finance_history','addresses/:id/token-transfers');
 expect(budget.status().unattributedProCalls).toBe(1);expect(budget.status().providerResetAt).toBeNull();
 const since=budget.status().trackingSince;expect(new ExplorerBudget(db).status().trackingSince).toBe(since);db.close();
});

test('concurrent reservations cannot overspend the daily budget',async()=>{const db=new Database(':memory:');const budget=new ExplorerBudget(db,60,10,20);const attempts=await Promise.all(Array.from({length:20},async()=>budget.take()));expect(attempts.filter(Boolean)).toHaveLength(3);expect(budget.status().credits).toBe(60);expect(budget.status().mode).toBe('cached');db.close();});
test('background scans leave a quarter of the local allowance for research',()=>{const db=new Database(':memory:');const budget=new ExplorerBudget(db,80,10,20);expect(budget.take(true)).toBe(true);expect(budget.take(true)).toBe(true);expect(budget.take(true)).toBe(true);expect(budget.take(true)).toBe(false);expect(budget.take(false)).toBe(true);db.close();});
test('provider remaining balance wins and reordered responses cannot increase it',()=>{const db=new Database(':memory:');const budget=new ExplorerBudget(db,80000,20000,20);budget.observe(new Response('{}',{headers:{'x-credits-remaining':'20030'}}));expect(budget.take()).toBe(true);expect(budget.take()).toBe(false);budget.observe(new Response('{}',{headers:{'x-credits-remaining':'90000'}}));expect(budget.status().remaining).toBe(20010);budget.observe(new Response('{}',{status:402}));expect(budget.status().remaining).toBe(20010);budget.exhausted();expect(budget.status().remaining).toBe(0);expect(budget.status().mode).toBe('cached');db.close();});
test('usage survives controller recreation and resets on the next UTC day',()=>{const db=new Database(':memory:');let now=Date.parse('2026-10-02T23:59:59Z');let budget=new ExplorerBudget(db,80,10,20,()=>now);budget.take();budget=new ExplorerBudget(db,80,10,20,()=>now);expect(budget.status().credits).toBe(20);now+=2000;expect(budget.status().credits).toBe(0);expect(budget.status().remaining).toBeNull();db.close();});
test('response snapshots keep their original age and exclude expired entries',()=>{const db=new Database(':memory:');let now=10000;const budget=new ExplorerBudget(db,80,10,20,()=>now);budget.write('test',{items:[1]},'source');now+=60001;expect(budget.read('test',60000)).toBeNull();expect(budget.read('test',86400000)?.fetchedAt).toBe(10000);expect(budget.read('test',86400000)?.payload).toEqual({items:[1]});now+=86400000;expect(budget.read('test',86400000)).toBeNull();db.close();});
// PRO fallback: the free public explorer replaces PRO whenever PRO cannot be used, and never spends PRO credits.
const PRO='https://api.blockscout.com/5042/api/v2/token-transfers',PUB='https://explorer.arc.io/api/v2/token-transfers';
function fakeFetch(routes:Record<string,()=>Response>){const calls:string[]=[];setExplorerFetchForTests(async url=>{calls.push(url);const route=Object.entries(routes).find(([prefix])=>url.startsWith(prefix));if(!route)throw new Error('offline');return route[1]();});return calls;}
const json=(body:unknown,status=200,headers:Record<string,string>={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
test('exhausted PRO credits move to the free public explorer without another PRO call',async()=>{
 const db=new Database(':memory:');const budget=initExplorerBudget(db);budget.observe(new Response('{}',{headers:{'x-credits-remaining':'0'}}));
 const calls=fakeFetch({'https://explorer.arc.io':()=>json({items:[{value:'7'}]})});
 const result=await explorerRequest(PRO,PUB,'test-only-key',-1);
 expect(result.source).toContain('genel');expect(result.payload).toEqual({items:[{value:'7'}]});
 expect(calls.every(url=>url.startsWith('https://explorer.arc.io'))).toBe(true);expect(budget.status().pro_calls).toBe(0);
 setExplorerFetchForTests(null);
});
test('a cut-off plan (401/403 or unclassified 402) is skipped for a while; remaining credits are not zeroed',async()=>{
 const db=new Database(':memory:');let now=Date.now();const budget=initExplorerBudget(db);
 for(const status of [401,403,402]){
  db.exec("DELETE FROM explorer_budget_meta WHERE name='pro_unavailable'");
  const calls=fakeFetch({'https://api.blockscout.com':()=>json({message:status===402?'Subscription inactive':'unauthorized'},status,{'x-credits-remaining':'500000'}),'https://explorer.arc.io':()=>json({items:[]})});
  const result=await explorerRequest(PRO,`${PUB}?s=${status}`,'test-only-key',-1);
  expect(result.source).toContain('PRO yedeği');expect(calls.filter(u=>u.startsWith('https://api.blockscout.com'))).toHaveLength(1);
  expect(budget.proUnavailable()).toContain(String(status));
  const again=fakeFetch({'https://explorer.arc.io':()=>json({items:[]})});
  await explorerRequest(PRO,`${PUB}?again=${status}`,'test-only-key',-1);expect(again.some(u=>u.startsWith('https://api.blockscout.com'))).toBe(false);
 }
 expect(budget.status().remaining).toBeGreaterThan(0);
 const later=new ExplorerBudget(db,80000,20000,20,()=>now+16*60000);expect(later.proUnavailable()).toBeNull();
 setExplorerFetchForTests(null);
});
test('out-of-credits and paid-chain 402s use the public explorer; other chains keep PRO',async()=>{
 const db=new Database(':memory:');const budget=initExplorerBudget(db);
 fakeFetch({'https://api.blockscout.com/8453':()=>json({message:'This chain requires Builder plan or higher'},402),'https://base.blockscout.com':()=>json({items:[1]})});
 const base=await explorerRequest('https://api.blockscout.com/8453/api/v2/token-transfers','https://base.blockscout.com/api/v2/token-transfers','k',-1);
 expect(base.source).toContain('plan dışı');expect(budget.restriction('8453')).toContain('Builder');expect(budget.proUnavailable()).toBeNull();
 fakeFetch({'https://api.blockscout.com':()=>json({items:[2]})});
 expect((await explorerRequest(PRO,`${PUB}?pro=1`,'k',-1)).source).toBe('Blockscout PRO');
 fakeFetch({'https://api.blockscout.com':()=>json({message:'Out of credits'},402),'https://explorer.arc.io':()=>json({items:[3]})});
 expect((await explorerRequest(PRO,`${PUB}?oc=1`,'k',-1)).source).toContain('PRO yedeği');expect(budget.status().remaining).toBe(0);
 setExplorerFetchForTests(null);
});
test('when the public explorer also fails, stored evidence is served, otherwise a clear error',async()=>{
 const db=new Database(':memory:');const budget=initExplorerBudget(db);budget.markProUnavailable('HTTP 401');
 budget.write(`${PUB}?stored=1`,{items:[{value:'42'}]},'Blockscout PRO');
 fakeFetch({'https://explorer.arc.io':()=>json({},503)});
 const stored=await explorerRequest(PRO,`${PUB}?stored=1`,'k',-1);expect(stored.cached).toBe(true);expect(stored.source).toContain('kayıtlı veri');
 await expect(explorerRequest(PRO,`${PUB}?missing=1`,'k',-1,false,true)).rejects.toThrow('503');
 fakeFetch({});await expect(explorerRequest(PRO,`${PUB}?offline=1`,'k',-1)).rejects.toThrow();
 setExplorerFetchForTests(null);
});
test('BLOCKSCOUT_PRO_DISABLED forces the public explorer and slows polling',async()=>{
 const db=new Database(':memory:');const budget=initExplorerBudget(db);const old=process.env.BLOCKSCOUT_PRO_DISABLED,oldKey=process.env.BLOCKSCOUT_PRO_API_KEY;
 process.env.BLOCKSCOUT_PRO_DISABLED='true';
 const calls=fakeFetch({'https://explorer.arc.io':()=>json({items:[]})});
 expect((await explorerRequest(PRO,`${PUB}?off=1`,'k',-1)).source).toContain('PRO yedeği');expect(calls.some(u=>u.includes('api.blockscout.com'))).toBe(false);
 expect(explorerFallbackReason()).toBe('disabled');expect(discoveryPolicy().mode).toBe('saving');expect(discoveryPolicy().liveMs).toBeGreaterThanOrEqual(30000);
 if(old===undefined)delete process.env.BLOCKSCOUT_PRO_DISABLED;else process.env.BLOCKSCOUT_PRO_DISABLED=old;if(oldKey===undefined)delete process.env.BLOCKSCOUT_PRO_API_KEY;else process.env.BLOCKSCOUT_PRO_API_KEY=oldKey;expect(budget.status().pro_calls).toBe(0);
 setExplorerFetchForTests(null);
});

test('a paid-chain restriction cannot zero the account or block other chains',()=>{const db=new Database(':memory:');const b=new ExplorerBudget(db);b.observe(new Response('{}',{headers:{'x-credits-remaining':'85790'}}));b.observe(new Response('{}',{status:402}));b.restrict('8453','Base requires Builder');expect(b.status().remaining).toBe(85790);expect(b.status().mode).toBe('normal');expect(b.restriction('8453')).toContain('Builder');expect(b.restriction('1')).toBeNull();expect(b.take()).toBe(true);db.close();});
test('legacy synthetic zero is invalidated once without clearing usage or genuine new zeros',()=>{const db=new Database(':memory:');let b=new ExplorerBudget(db);b.take();b.exhausted();db.exec("DELETE FROM explorer_budget_meta WHERE name='402-fix'");b=new ExplorerBudget(db);expect(b.status().remaining).toBeNull();expect(b.status().pro_calls).toBe(1);b.exhausted();b=new ExplorerBudget(db);expect(b.status().remaining).toBe(0);db.close();});
