import {expect,test} from 'bun:test';
import type {LiveTx,TxMovement} from '../src/chain-explorer';
import {EMPTY_FILTER,KIND_GROUPS,activeCount,filterFrom,filterQuery,isActive,matchesFilter,minimumUnits,partiesOf,spanOf,toldAmounts,tokensOf,type Filter} from '../src/tx-filter';
import {describeTransaction} from '../src/tx-sentence';

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),C='0x'+'c3'.repeat(20),ZERO='0x'+'0'.repeat(40);
const USDC='0x3600000000000000000000000000000000000000',EURC='0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1',BTC='0x171a4217b86a807a64eb94757db6849fb4bdbaa0',OTHER='0x'+'d4'.repeat(20);
const usd=(value:number)=>(BigInt(Math.round(value*1e6))*10n**12n).toString();
const move=(from:string,to:string,token:string,raw:string,extra:Partial<TxMovement>={}):TxMovement=>({from,to,token,symbol:token===USDC?'USDC':'X',decimals:token===USDC?18:6,raw,nftId:null,trusted:true,...extra});
const tx=(extra:Partial<LiveTx>={}):LiveTx=>({hash:'0x'+'1'.repeat(64),from:A,to:B,created:null,block:10,position:0,timestamp:'2026-12-24T10:00:00.000Z',ok:true,selector:'0x12345678',method:'run',value:'0',fee:'1',gasUsed:'1',gasLimit:'1',gasPrice:'1',nonce:0,movements:[],...extra});
const filter=(extra:Partial<Filter>={}):Filter=>({...EMPTY_FILTER,...extra}),read=(text:string)=>filterFrom(new URLSearchParams(text));

test('every kind of sentence belongs to exactly one group',()=>{
  const all=KIND_GROUPS.flatMap(group=>group.kinds);
  expect([...all].sort()).toEqual(['approve','bridge','burn','call','create','deposit','liquidity','many','mint','move','receive','send','swap']);
});

test('a link gives the filter back, in one spelling',()=>{
  const full=filter({kinds:['transfer','swap'],token:USDC,min:'10000',who:B});
  expect(filterQuery(full)).toBe(`type=transfer,swap&token=usdc&min=10000&who=${B}`);
  expect(read(filterQuery(full))).toEqual(full);
  expect(read(`type=swap,transfer,swap&token=${USDC.toUpperCase().replace('0X','0x')}&min=010000.500&who=${B.toUpperCase().replace('0X','0x')}`)).toEqual(filter({kinds:['transfer','swap'],token:USDC,min:'10000.5',who:B}));
  expect(filterQuery(read(`token=${OTHER}`))).toBe(`token=${OTHER}`);
  expect(filterQuery(EMPTY_FILTER)).toBe('');expect(isActive(EMPTY_FILTER)).toBe(false);
  expect(read('result=ok&who=me')).toEqual(filter({result:'ok',who:'me'}));expect(activeCount(full)).toBe(5);
});

test('what cannot be read in a link is left out',()=>{
  expect(read('result=maybe&type=foo,,create&token=doge&min=-5&who=everyone')).toEqual(filter({kinds:['create']}));
  for(const min of ['1e9','0','0x10','1,5',' ','9'.repeat(30)])expect(read(`min=${min}`).min).toBe('');
});

test('a failed transaction moved nothing: type, token and amount fall away',()=>{
  expect(read(`result=failed&type=swap&token=usdc&min=5&who=${A}`)).toEqual(filter({result:'failed',who:A}));
});

test('an amount is only asked of a token whose decimals are known',()=>{
  expect(read(`token=${OTHER}&min=5`)).toEqual(filter({token:OTHER}));
  expect(minimumUnits(filter({min:'10000'}))).toEqual({coin:'usdc',units:10_000_000_000});
  expect(minimumUnits(filter({token:BTC,min:'0.00000001'}))).toEqual({coin:'btc',units:1});
  expect(minimumUnits(filter({token:EURC,min:'1.5'}))).toEqual({coin:'eurc',units:1_500_000});
  expect(minimumUnits(EMPTY_FILTER)).toBeNull();
});

test('the written amount decides, not a larger one inside the transaction',()=>{
  // The sender only received 5; the pool moved 900 between others.
  const swap=tx({movements:[move(B,C,USDC,usd(900)),move(C,B,USDC,usd(900)),move(B,A,USDC,usd(5))]});
  expect(describeTransaction(swap).kind).toBe('receive');
  expect(toldAmounts(swap)).toEqual({usdc:5_000_000,eurc:0,btc:0,largest:false});
  expect(matchesFilter(swap,filter({min:'5'}),null)).toBe(true);expect(matchesFilter(swap,filter({min:'5.000001'}),null)).toBe(false);
});

test('a sentence without an amount answers with its largest single movement and says so',()=>{
  const many=tx({movements:[move(B,C,USDC,usd(12.5)),move(C,OTHER,USDC,usd(40)),move(B,C,EURC,'7000000'),move(C,OTHER,OTHER,'99999999999')]});
  expect(describeTransaction(many).kind).toBe('many');
  expect(toldAmounts(many)).toEqual({usdc:40_000_000,eurc:7_000_000,btc:0,largest:true});
});

test('a plain send is written with its value; nothing is counted for a failed one',()=>{
  const plain=tx({selector:null,method:null,value:usd(3),movements:null});
  expect(toldAmounts(plain).usdc).toBe(3_000_000);expect([...tokensOf(plain)]).toEqual([USDC]);
  expect(toldAmounts({...plain,ok:false})).toEqual({usdc:0,eurc:0,btc:0,largest:false});
  // A fraction below the smallest unit never rounds up over the limit.
  expect(toldAmounts({...plain,value:'2999999999999999999'}).usdc).toBe(2_999_999);
  // A sum too large for a plain number stays the largest one.
  expect(toldAmounts({...plain,value:(10n**60n).toString()}).usdc).toBe(Number.MAX_SAFE_INTEGER);
});

test('a token matches when it moved, or when its use was allowed',()=>{
  const allow=tx({selector:'0x095ea7b3',method:'approve',to:USDC});
  expect(matchesFilter(allow,filter({token:USDC}),null)).toBe(true);expect(matchesFilter(allow,filter({token:EURC}),null)).toBe(false);
  expect(matchesFilter(tx({to:USDC}),filter({token:USDC}),null)).toBe(false);
  expect(matchesFilter(tx({movements:[move(A,B,OTHER,'1')]}),filter({token:OTHER}),null)).toBe(true);
});

test('"whose" looks at the sender, the target, the new contract and both ends of a movement',()=>{
  const made=tx({to:null,created:C}),moved=tx({movements:[move(C,OTHER,EURC,'1')]});
  expect([...partiesOf(moved)].sort()).toEqual([A,B,C,OTHER].sort());expect([...partiesOf(made)]).toEqual([A,C]);
  expect([...partiesOf(tx({movements:[move(ZERO,A,EURC,'1')]}))]).not.toContain(ZERO);
  expect(matchesFilter(moved,filter({who:OTHER}),null)).toBe(true);
  expect(matchesFilter(moved,filter({who:'watch'}),new Set([OTHER]))).toBe(true);
  expect(matchesFilter(moved,filter({who:'watch'}),new Set())).toBe(false);
});

test('result and type are read from the row; an unknown result is neither',()=>{
  expect(matchesFilter(tx({ok:false}),filter({result:'failed'}),null)).toBe(true);
  for(const result of ['ok','failed'] as const)expect(matchesFilter(tx({ok:null}),filter({result}),null)).toBe(false);
  expect(matchesFilter(tx({to:null,created:C}),filter({kinds:['create']}),null)).toBe(true);
  expect(matchesFilter(tx(),filter({kinds:['create','bridge']}),null)).toBe(false);
});

test('the span is written as it is, and 24 hours only when it is full',()=>{
  const at=(seconds:number)=>spanOf({fromAt:'2026-12-23T10:00:00.000Z',toAt:new Date(Date.parse('2026-12-23T10:00:00.000Z')+seconds*1000).toISOString()});
  expect(at(86400)).toEqual({text:'son 24 saat',values:[]});expect(at(86399)).toEqual({text:'son 24 saat',values:[]});
  expect(at(86300)).toEqual({text:'son {0} saat {1} dakika',values:[23,58]});
  expect(at(7200)).toEqual({text:'son {0} saat',values:[2]});expect(at(1859)).toEqual({text:'son {0} dakika',values:[30]});
  expect(at(12)).toEqual({text:'son 1 dakikadan kısa süre',values:[]});
});
