import {expect,test} from 'bun:test';
import type {CityBuilding} from '../src/city/contract';
import {findNamed,readSearch,terminalUrl} from '../src/city/search';
import {classifyQuery} from '../src/terminal-command';

const A='0x'+'aB'.repeat(20),T='0x'+'cD'.repeat(32);
const building=(slot:number,name:string|null,count:number|null):CityBuilding=>({slot,address:`0x${String(slot).padStart(40,'0')}`,name,level:name?'verified':'address',source:null,count});
const list=[building(0,'USDC',9),building(6,'Uniswap',3),building(5,'Uniswap',7),building(8,'Circle Gateway',2),building(12,null,90),building(13,'EntryPoint',null)];

test('an address, a transaction and a block are told apart, however they were pasted',()=>{
  expect(readSearch(`  ${A}\n`)).toEqual({kind:'address',value:A.toLowerCase()});
  expect(readSearch(`https://explorer.arc.io/address/${A}?tab=txs`)).toEqual({kind:'address',value:A.toLowerCase()});
  expect(readSearch(A.toUpperCase())).toEqual({kind:'address',value:A.toLowerCase()});
  expect(readSearch(T)).toEqual({kind:'tx',value:T.toLowerCase()});
  expect(readSearch(`https://explorer.arc.io/tx/${T}#logs`)).toEqual({kind:'tx',value:T.toLowerCase()});
  expect(readSearch('1234567')).toEqual({kind:'block',value:'1234567'});
  expect(readSearch('https://explorer.arc.io/block/1234567')).toEqual({kind:'block',value:'1234567'});
  expect(readSearch('   ')).toEqual({kind:'empty'});
  for(const cut of [A.slice(0,-1),A+'0',T.slice(0,-1),T+'0','0x'])expect([cut,readSearch(cut).kind]).toEqual([cut,'name']);
});
test('the Terminal reads the same words the same way',()=>{
  const kinds={address:'address',hash:'tx',block:'block',text:'name',empty:'empty'} as const;
  for(const text of ['',A,T,'0','007','12','uniswap',A.slice(2),'9'.repeat(16),'9'.repeat(17)])expect([text,readSearch(text).kind]).toEqual([text,kinds[classifyQuery(text).type]]);
});
test('a building is found by its name, the busiest first',()=>{
  const slot=(text:string)=>findNamed(text,list)?.slot??null;
  expect([slot('usdc'),slot('uni'),slot(' UNISWAP '),slot('entry')]).toEqual([0,5,5,13]);
  // The second word of a name, and the letters of a Turkish keyboard.
  expect([slot('gateway'),slot('UNİSWAP'),slot('unıswap')]).toEqual([8,5,5]);
  for(const text of ['','u',' ','teway','0x0000','yok böyle bir ad'])expect([text,slot(text)]).toEqual([text,null]);
});
test('what is not a building opens its Terminal page',()=>{
  expect(terminalUrl(readSearch(A))).toBe(`/arc/addresses/${A.toLowerCase()}`);
  expect(terminalUrl(readSearch(T))).toBe(`/arc/tx/${T.toLowerCase()}`);
  expect(terminalUrl(readSearch('12'))).toBe('/arc/blocks/12');expect(terminalUrl(readSearch('uni'))).toBeNull();expect(terminalUrl(readSearch(''))).toBeNull();
});
