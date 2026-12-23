import {expect,test} from 'bun:test';
import type {LiveTx} from '../src/chain-explorer';
import type {BridgeFlowSnapshot} from '../src/bridge-flow';
import {bridgePanel,dailyPanel,mostCalled,tokenList} from '../src/live-panels';
import {REST_TTL,explorerRestTtl} from './chainExplorer';

const at=(letter:string)=>'0x'+letter.repeat(40);
const call=(to:string|null,ok:boolean|null)=>({hash:'0x1',to,ok} as LiveTx);

test('the most called addresses count successes, failures and unknown results apart',()=>{
  const txs=[call(at('a'),true),call(at('b'),false),call(at('a'),false),call(null,true),call(at('b'),false),call(at('b'),null),call(at('c'),true)];
  expect(mostCalled(txs,2)).toEqual([{address:at('b'),calls:3,failed:2},{address:at('a'),calls:2,failed:1}]);
  expect(mostCalled([],5)).toEqual([]);
});

const row=(symbol:string,holders:string|null,price:string|null,address=at('d'))=>({address,symbol,data:{name:`${symbol} name`,holders_count:holders,exchange_rate:price,icon_url:'x'}});
test('tokens are ordered by holders; a missing price or count stays unknown; a borrowed name is marked',()=>{
  const list=tokenList([row('LINK','172','7.66'),row('USDC','1360914','0.99','0x3600000000000000000000000000000000000000'),row('NEW',null,null),row('USDC','9000',null)]);
  expect(list.map(item=>[item.symbol,item.holders,item.price,item.trusted])).toEqual([['USDC',1360914,0.99,true],['USDC',9000,null,false],['LINK',172,7.66,true],['NEW',null,null,true]]);
});

test('a long name that passes for a known asset is left out, whatever the symbol says',()=>{
  const named=(symbol:string,name:string,address=at('d'))=>tokenList([{address,symbol,data:{name}}])[0].name;
  expect(['USD Coin','USDC','Euro Coin','USDС','Circle Wrapped Bitcoin','500 USDC','Free USD Coin','U S D C','USD Coin+','USD Coin/Circle','USD-Coin-Official','USD Coin2','USÐ Coin','USĐ Coin','USDᴄ','US₫ Coin','ÜŞD Coin','a '.repeat(50_000)].map(name=>named('ABC',name))).toEqual(Array(18).fill(''));
  expect(named('','USD Coin')).toBe('');expect(named('LINK','Chainlink')).toBe('Chainlink');expect(named('TRYX','Türk Lirası')).toBe('Türk Lirası');expect(named('円','日本円')).toBe('日本円');expect(named('XAUM','Matrixdock Gold')).toBe('Matrixdock Gold');
  expect(named('cirBTC','Circle Wrapped Bitcoin','0x171a4217b86a807a64eb94757db6849fb4bdbaa0')).toBe('Circle Wrapped Bitcoin');
});

const days=[{date:'2026-12-20',value:900},{date:'2026-12-21',value:1200},{date:'2026-12-22',value:700},{date:'2026-12-23',value:40}],now=new Date('2026-12-23T08:00:00Z');
test('the daily chart leaves the unfinished day out and names its peak and its last full day',()=>{
  expect(dailyPanel(days,now)).toEqual({days:days.slice(0,3),last:days[2],peak:days[1]});
  expect(dailyPanel([days[0],days[1]],now)).toMatchObject({last:days[1],peak:days[1]});
  expect(dailyPanel([],now)).toBeNull();expect(dailyPanel([days[3]],now)).toBeNull();
});

const total=(network:string|null,inRaw:string,outRaw:string,inCount=1,outCount=1)=>({domain:network?1:null,network,inRaw,outRaw,inCount,outCount});
test('the bridge panel keeps six networks, counts every movement and says which hours it covers',()=>{
  const time=(timestamp:string|null)=>({timestamp});
  const data={rows:[time('2026-12-23T07:57:17Z'),time(null),time('2026-12-23T05:01:00Z')],totals:[total('A','5000000','0',2,0),total(null,'1000000','500000'),...'BCDEFG'.split('').map(n=>total(n,'1','1'))],failed:[{section:'transmitter',error:'x'}]} as unknown as BridgeFlowSnapshot;
  const panel=bridgePanel(data);
  expect(panel.rows).toHaveLength(6);expect(panel.rows[0]).toEqual({network:'A',in:5,out:0});expect(panel.rows[1]).toEqual({network:null,in:1,out:.5});
  expect(panel).toMatchObject({count:16,from:'2026-12-23T05:01:00Z',to:'2026-12-23T07:57:17Z',partial:true,max:5});
  expect(bridgePanel({rows:[],totals:[],failed:[]} as unknown as BridgeFlowSnapshot)).toMatchObject({rows:[],count:0,from:null,to:null,partial:false});
});

test('the plain token list and the daily chart are kept for ten minutes, a filtered page is not',()=>{
  expect(explorerRestTtl({kind:'tokens'})).toBe(REST_TTL);expect(explorerRestTtl({kind:'txChart'})).toBe(REST_TTL);expect(REST_TTL).toBe(600_000);
  for(const q of [{kind:'tokens',cursor:'x'},{kind:'tokens',q:'usdc'},{kind:'transactions'}] as const)expect(explorerRestTtl(q)).toBeNull();
});
