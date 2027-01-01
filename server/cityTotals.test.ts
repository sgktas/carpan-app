import {expect,test} from 'bun:test';
import {PROJECTS,FIXED,CONTRACT_NAMES} from './cityNames';
import {createCityTotals} from './cityTotals';

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),HOUR=3600_000,settle=()=>new Promise(done=>setTimeout(done,5));
function totals(answer:(address:string)=>Promise<unknown>){let now=1e12;const asked:string[]=[],of=createCityTotals({ask:address=>{asked.push(address);return answer(address);},clock:()=>now,patience:20});return {of,asked,pass:(ms:number)=>{now+=ms;}};}

test('many readers cost one question an hour for each address',async()=>{
  let n=49;const one=totals(async()=>({transactions_count:String(n)}));
  expect(await Promise.all(Array.from({length:50},()=>one.of(A)))).toEqual(Array(50).fill(49));expect(one.asked).toEqual([A]);expect(await one.of(B)).toBe(49);
  one.pass(HOUR-1);n=50;expect(await one.of(A)).toBe(49);expect(one.asked).toEqual([A,B]);
  // The first who comes after a quiet night gets the number of now.
  one.pass(9*HOUR);expect(await one.of(A)).toBe(50);expect(one.asked).toEqual([A,B,A]);
});
test('a slow, a failing or a strange source never holds the card',async()=>{
  const slow=totals(()=>new Promise(()=>{})),started=Date.now();expect(await slow.of(A)).toBeNull();expect(Date.now()-started).toBeLessThan(500);expect(await slow.of(A)).toBeNull();expect(slow.asked).toEqual([A]);
  const late=totals(async()=>late.asked.length>1?new Promise(()=>{}):{transactions_count:49});expect(await late.of(A)).toBe(49);late.pass(HOUR);expect(await late.of(A)).toBe(49);
  // An explorer that is still counting says 0; that is no total.
  for(const answer of [{transactions_count:'0'},{},null,{transactions_count:'-1'},{transactions_count:'many'},{transactions_count:1.5}])expect(await totals(async()=>answer).of(A)).toBeNull();
  let broken=true;const one=totals(async()=>{if(broken)throw new Error('closed');return {transactions_count:7};});expect(await one.of(A)).toBeNull();broken=false;
  // Not asked again with every reader while it fails.
  expect(await one.of(A)).toBeNull();one.pass(HOUR/2-1);expect(await one.of(A)).toBeNull();expect(one.asked).toHaveLength(1);one.pass(1);expect(await one.of(A)).toBe(7);
});
test('an old number outlives a source that fails for a while, but not a whole day',async()=>{
  let broken=false;const one=totals(async()=>{if(broken)throw new Error('closed');return {transactions_count:7};});expect(await one.of(A)).toBe(7);broken=true;
  one.pass(5*HOUR);expect(await one.of(A)).toBe(7);await settle();one.pass(20*HOUR);expect(await one.of(A)).toBeNull();
});
test('each project stands once, by its own lower-case address and with an official page',()=>{
  const list=Object.entries(PROJECTS);expect(list.map(([,item])=>item.name).sort()).toEqual(['AchSwap','Aero','Astock','FlowFi','Ordenfi','Peach','SocialPay','UnitFlow','Wirex (AnimusSettler)','Wirex (FundsManagement)']);
  for(const [address,{source}] of list){expect(address).toMatch(/^0x[0-9a-f]{40}$/);expect(source).toMatch(/^https:\/\//);expect(FIXED.some(item=>item.address===address)||address in CONTRACT_NAMES).toBe(false);}
});
