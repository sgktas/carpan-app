import {expect,test} from 'bun:test';
import {Database} from 'bun:sqlite';
import {initMethodNames,lookupMethod,methodNames,nextLookup} from './arcMethodNames';

const HASH='0x'+'1'.repeat(64),CODE='0x2f139e4f',DAY=86400000;
const code=(n:number)=>'0x'+n.toString(16).padStart(8,'0');
function setup(){const db=new Database(':memory:');let now=Date.parse('2026-12-23T10:00:00Z');const clock=()=>now;initMethodNames(db,clock);return {db,clock,pass:(ms:number)=>{now+=ms;}};}

test('a name is asked once and survives a restart',async()=>{
  const {db,clock,pass}=setup();const asked:string[]=[];
  const load=async(hash:string)=>{asked.push(hash);return 'execute_route';};
  await lookupMethod(CODE,HASH,load);pass(60000);
  initMethodNames(db,clock);await lookupMethod(CODE,HASH,load);
  expect(methodNames([CODE,code(1)])).toEqual({[CODE]:'execute_route'});
  expect(asked).toEqual([HASH]);
});

test('only a plain function name is accepted',async()=>{
  const {pass}=setup();
  for(const [i,name] of ['<b>x</b>','a b','9lives','x'.repeat(81),''].entries()){await lookupMethod(code(i),HASH,async()=>name);pass(60000);}
  expect(methodNames([0,1,2,3,4].map(code))).toEqual({});
  await lookupMethod('nonsense',HASH,async()=>'transfer');
  expect(methodNames(['nonsense'])).toEqual({});
});

test('a code without a name is asked again after seven days, a failed source at once',async()=>{
  const {pass}=setup();let count=0;
  await lookupMethod(CODE,HASH,async()=>{count++;return null;});pass(6*DAY);
  expect(nextLookup([{selector:CODE,hash:HASH}])).toBeNull();
  await lookupMethod(CODE,HASH,async()=>{count++;return null;});expect(count).toBe(1);pass(DAY+1);
  await lookupMethod(CODE,HASH,async()=>{count++;throw Error('down');});pass(60000);
  expect(nextLookup([{selector:CODE,hash:HASH}])).toEqual({selector:CODE,hash:HASH});
  await lookupMethod(CODE,HASH,async()=>{count++;return 'found';});
  expect(count).toBe(3);expect(methodNames([CODE])).toEqual({[CODE]:'found'});
});

test('one question per refresh and sixty per day, failures included',async()=>{
  const {pass}=setup();let count=0;
  const ask=(n:number)=>lookupMethod(code(n),HASH,async()=>{count++;if(n%2)throw Error('down');return 'name';});
  await Promise.all([ask(1),ask(2)]);expect(count).toBe(1);
  for(let n=3;n<100;n++){pass(60000);await ask(n);}
  expect(count).toBe(60);
  pass(DAY);await ask(200);expect(count).toBe(61);
});

test('the most frequent unknown code is asked first',()=>{
  setup();
  expect(nextLookup([{selector:code(1),hash:'a'},{selector:code(2),hash:'b'},{selector:code(2),hash:'c'}])).toEqual({selector:code(2),hash:'b'});
  expect(nextLookup([])).toBeNull();
});
