import {expect,test} from 'bun:test';
import {readdirSync,readFileSync} from 'node:fs';
import fixture from '../e2e/fixtures/entity.json';
import type {ExplorerRow} from '../src/chain-explorer';
import type {WalletTransfer} from '../src/arc-wallet';
import {addressOf,balancePoints,callSummary,canChange,longName,holderShares,movementOf,partyNames,transactionOf,usdcPeers} from '../src/entity-data';
import {toLiveTx} from '../src/live-history';
import {describeTransaction,movementText,netResult} from '../src/tx-sentence';
import {trustedName,trustedToken} from '../src/token-name';
import {price} from '../src/components/terminal/entity/format';

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),C='0x'+'c3'.repeat(20),ZERO='0x'+'0'.repeat(40),USDC='0x3600000000000000000000000000000000000000';
const detail=fixture.tx.detail as Record<string,unknown>,failed=fixture.txFail.detail as Record<string,unknown>;
const rows=(value:{items:unknown[]})=>value.items as ExplorerRow[];
const transfer=(extra:Record<string,unknown>={},token:Record<string,unknown>={})=>({from:{hash:A},to:{hash:B},token:{address_hash:C,symbol:'ART',decimals:'2',type:'ERC-20',...token},total:{value:'150',decimals:'2'},...extra});

test('a recorded transaction is read whole from its own answer',()=>{
  const read=transactionOf(detail)!;
  expect(read.tx).toMatchObject({from:'0x915926b61b61ef91ea00a46cccf6a85c289b32a1',block:37904744,ok:true,method:'transferAndMulticall',selector:'0xf9e4bab4'});
  expect(read.block).toBe(37904744);expect(read.tx.movements).toHaveLength(fixture.txTransfers.items.length);expect(read.complete).toBe(true);
  expect(read.burnt).toBe(detail.transaction_burnt_fee as string);expect(read.tip).toBe(detail.priority_fee as string);
  expect(describeTransaction(read.tx).kind).toBe('swap');
  expect(read.names[USDC]).toBe('USDC');expect(read.names['0x171a4217b86a807a64eb94757db6849fb4bdbaa0']).toBe('cirBTC');
  expect(read.names['0x0729e2a4716d9f7dd17858d5d504426d228697f7']).toBe('RelayRouter');
});

test('what was not read is never told as none',()=>{
  expect(transactionOf(failed)!.tx).toMatchObject({ok:false,movements:[]});
  expect(transactionOf({...detail,token_transfers:null})).toMatchObject({complete:false,tx:{movements:null}});
  expect(transactionOf({...detail,token_transfers_overflow:true})!.complete).toBe(false);
  const some=detail.token_transfers as unknown[];
  expect(transactionOf({...detail,token_transfers:[...some,{from:{hash:A}}]})).toMatchObject({complete:false});
  const waiting=transactionOf({...detail,block_number:null,status:null,result:'pending',token_transfers:[],timestamp:null})!;
  expect(waiting.block).toBeNull();expect(waiting.tx.ok).toBeNull();expect(waiting.tx.movements).toBeNull();
  expect(transactionOf({})).toBeNull();
});

test('a bare method code takes the saved name',()=>{
  expect(transactionOf(failed,{'0x82916bee':'moveAll'})!.tx.method).toBe('moveAll');
  expect(transactionOf(failed)!.tx.method).toBe('0x82916bee');
});

test('the result table starts with the sender and balances for every asset',()=>{
  const {tx}=transactionOf(detail)!,{lines,through}=netResult(tx.movements!,tx.from),sums=new Map<string,bigint>();
  expect(lines[0].address).toBe(tx.from);
  for(const line of lines)for(const [list,sign] of [[line.gave,-1n],[line.got,1n]] as const)for(const item of list)sums.set(item.token,(sums.get(item.token)||0n)+sign*BigInt(item.raw!));
  expect(sums.size).toBeGreaterThan(1);expect([...sums.values()].every(value=>value===0n)).toBe(true);
  expect(through.length).toBeGreaterThan(0);for(const address of through)expect(lines.some(line=>line.address===address)).toBe(false);
});

test('mint and burn have a line of their own, at the end',()=>{
  const move=(from:string,to:string,raw='5',token=C)=>({from,to,token,symbol:'ART',decimals:0,raw,nftId:null,trusted:true});
  const {lines,through}=netResult([move(ZERO,A),move(A,B),move(B,ZERO,'2')],B);
  expect(lines.map(line=>line.address)).toEqual([B,ZERO]);expect(through).toEqual([A]);
  expect(lines[1].gave[0].raw).toBe('3');
  // A payment of nothing is a known trick to appear in someone's list; it neither gives nor passes on.
  expect(netResult([move(A,B),move(C,A,'0')],A).through).toEqual([]);
  expect(netResult([move(B,C)],A).lines[0]).toEqual({address:A,gave:[],got:[]});
  expect(netResult([],A)).toEqual({lines:[],through:[]});
});

test('several copies of one NFT are counted',()=>{
  const art=(from:string,to:string,value:string)=>movementOf(transfer({from:{hash:from},to:{hash:to},total:{token_id:'7',value,decimals:null}},{type:'ERC-1155',decimals:null}))!;
  expect(art(A,B,'5')).toMatchObject({nftId:'7',raw:null,quantity:'5'});
  const {lines}=netResult([art(A,B,'5'),art(B,A,'3')],A);
  expect(movementText(lines[0].gave[0],'tr-TR')).toBe('2 × ART #7');
  const single=movementOf(transfer({total:{token_id:'9'}},{type:'ERC-721',decimals:null}))!;
  expect(single.quantity).toBeUndefined();expect(movementText(single,'tr-TR')).toBe('ART #9');
});

test('a token that borrows a known name is marked, wherever its row comes from',()=>{
  expect(movementOf(transfer())).toEqual({from:A,to:B,token:C,symbol:'ART',decimals:2,raw:'150',nftId:null,trusted:true});
  expect(movementOf(transfer({},{symbol:'USDC'}))!.trusted).toBe(false);
  expect(movementOf(transfer({},{address_hash:USDC,symbol:'USDC',decimals:'6'}))!.trusted).toBe(true);
  expect(movementOf(transfer({},{symbol:'A\u202eRT\u200b'}))!.symbol).toBe('ART');
  for(const row of rows(fixture.token.transfers))expect(movementOf(row.data)).toMatchObject({from:row.from!,to:row.to!,raw:row.raw,decimals:8});
  for(const bad of [null,{},transfer({from:null}),transfer({total:{}}),transfer({total:{value:'-1'}}),transfer({},{address_hash:'x'})])expect(movementOf(bad)).toBeNull();
});

test('generic proxies and wallet programs give no name',()=>{
  const party=(name:string|null,program?:string)=>({hash:A.toUpperCase().replace('0X','0x'),name,implementations:program?[{name:program}]:[]});
  for(const [name,program,shown] of [['SafeProxy','SafeL2',undefined],['OptimizedTransparentUpgradeableProxy','Vault','Vault'],['FiatTokenProxy',undefined,undefined],['Morpho',undefined,'Morpho'],['USDC',undefined,undefined]] as const)expect(partyNames([party(name,program)])[A]).toBe(shown as string);
  expect(partyNames([null,'x',{}])[USDC]).toBe('USDC');
});

test('the kind of an address',()=>{
  const wallet=addressOf(fixture.delegated.address.detail),contract=addressOf(fixture.contract.address.detail);
  expect(wallet).toMatchObject({kind:'wallet',delegate:null,name:null});
  expect(contract).toMatchObject({kind:'contract',verified:true,name:null,creator:'0x4e59b44847b379578588920ca78fbf26c0b4956c',proxy:{type:'eip1967',targets:[{address:'0xb460c6cbe9011555ed11b629cfe7512830196113',name:null}]}});
  expect(contract.creationTx).toMatch(/^0x[0-9a-f]{64}$/);
  // A wallet that lends its address to a program is still a wallet.
  const lent={hash:A,is_contract:true,proxy_type:'eip7702',name:null,implementations:[{address_hash:B,name:'CircleTreasury'}]};
  // The program's name is not the wallet's: anyone can lend an address to a program with any name.
  expect(addressOf(lent)).toMatchObject({kind:'wallet',delegate:B,proxy:null,name:null});expect(partyNames([lent])[A]).toBeUndefined();
  expect(addressOf({...lent,name:'Kasa'}).name).toBe('Kasa');
  expect(addressOf({hash:A,is_contract:true,token:{address_hash:A,symbol:'ART',name:'Art',decimals:'2',type:'ERC-20'}})).toMatchObject({kind:'token',verified:null,token:{type:'ERC-20',symbol:'ART',name:'Art',decimals:2}});
});

test('what a contract is called for',()=>{
  const calls=rows(fixture.contract.transactions).flatMap(row=>toLiveTx(row,{movements:{},covered:[]},{})||[]),summary=callSummary(calls);
  expect(calls).toHaveLength(50);expect(summary.methods.reduce((sum,[,count])=>sum+count,0)).toBe(50);
  expect(summary.methods[0][1]).toBeGreaterThanOrEqual(summary.methods.at(-1)![1]);
  expect(summary.callers).toBe(new Set(calls.map(tx=>tx.from)).size);expect(summary.seconds).toBeGreaterThan(0);
  // The deployment is in the contract's own list; it called no method.
  expect(callSummary([{...calls[0],to:null,method:null,selector:null}]).methods).toEqual([['',1]]);expect(callSummary([{...calls[0],method:null,selector:null}]).methods).toEqual([[null,1]]);
  expect(callSummary(calls.slice(0,1)).seconds).toBeNull();expect(callSummary([]).methods).toEqual([]);
});

test('shares are parts of the supply on Arc; without a supply there is no share',()=>{
  const list=rows(fixture.token.holders),supply=(fixture.token.token.detail as Record<string,string>).total_supply;
  expect(holderShares(list,supply)[0]).toMatchObject({address:'0x34cd04070dd72b14e241112f6d83812df5af7fcd',contract:true,raw:'300562659774'});
  expect(holderShares(list,supply)[0].percent).toBeCloseTo(85.94,2);
  // A wallet that lent its address to a program has code too, but it is no contract.
  const lent={...list[0],data:{...list[0].data,address:{...(list[0].data.address as object),is_contract:true,proxy_type:'eip7702'}}};expect(holderShares([lent],supply)[0].contract).toBe(false);
  expect(holderShares(list,null)[0].percent).toBeNull();expect(holderShares(list,'0')[0].percent).toBeNull();
});

test('counterparties are ranked by USDC, not by the number of payments',()=>{
  const item=(from:string,to:string,raw:string,direction:'in'|'out'|'self',token=USDC)=>({from,to,raw,direction,token,decimals:6}) as WalletTransfer;
  expect(usdcPeers([item(A,B,'1','out'),item(A,B,'1','out'),item(C,A,'9','in'),item(A,A,'99','self'),item(A,B,'500','out',C)])).toEqual([{address:C,incoming:9n,outgoing:0n},{address:B,incoming:0n,outgoing:2n}]);
  // What was minted or burnt was exchanged with no one.
  expect(usdcPeers([item(ZERO,A,'900','in'),item(A,ZERO,'900','out'),item(C,A,'9','in')])).toEqual([{address:C,incoming:9n,outgoing:0n}]);
  expect(usdcPeers(fixture.wallet.history.items as WalletTransfer[],3)).toHaveLength(3);
});

test('balance points run from old to new and skip what is broken',()=>{
  const point=(block:number,timestamp:string|null,raw:string|null)=>({block,timestamp,raw}) as ExplorerRow;
  expect(balancePoints([point(3,'2026-12-03T00:00:00Z','30500000999999999999'),point(2,null,'20'),point(1,'2026-12-01T00:00:00Z','10'),point(4,'2026-12-04T00:00:00Z',null)])).toEqual([{at:Date.parse('2026-12-01T00:00:00Z'),raw:'0'},{at:Date.parse('2026-12-03T00:00:00Z'),raw:'30500000'}]);
});
test('a proxy that can be pointed at other code is told apart from a fixed copy',()=>{
  expect(['eip1967','eip1967_oz','eip1967_beacon','eip1822','eip2535'].map(canChange)).toEqual([true,true,true,true,true]);expect(['eip1167','clone_with_immutable_arguments'].map(canChange)).toEqual([false,false]);
  // A kind we do not know is not claimed either way.
  expect(canChange('something_new')).toBeNull();
});
test('the long name of a token is shown only when it borrows nothing, whatever its symbol says',()=>{
  const token=`0x${'5e'.repeat(20)}`,usdc='0x3600000000000000000000000000000000000000';
  expect(longName(token,{symbol:'GM',name:'GM Cards'})).toBe('GM Cards');expect(longName(usdc,{symbol:'USDC',name:'USD Coin'})).toBe('USD Coin');
  for(const name of ['USD Coin','Circle USDC (official)','US\u200bDC',7,null])expect(longName(token,{symbol:'GM',name})).toBe('');
  // Nothing to add when it only repeats the symbol.
  expect(longName(token,{symbol:'GM',name:'GM'})).toBe('');
});
test('the first bytes of a deployment are not a method, and its highest fee is not a paid one',()=>{
  const deployed=transactionOf({...detail,to:null,method:null,raw_input:'0x6080604052348015'})!;
  expect(deployed.tx).toMatchObject({to:null,method:null,selector:null});expect(deployed.feePaid).toBe(true);
  expect(transactionOf({...detail,block_number:null,fee:{type:'maximum',value:'9365000000000000'}})!.feePaid).toBe(false);
});
test('a digit or a letter that passes for another one does not hide a borrowed name',()=>{
  for(const name of ['U5DC','EVRC','u5dc','cir8TC','VSDC'])expect([name,trustedToken(C,name),trustedName(C,name)]).toEqual([name,false,false]);
  for(const name of ['USDT','WUSD','SOLVE','V5'])expect([name,trustedToken(C,name)]).toEqual([name,true]);
  for(const name of ['EVRC Coin','Evro Coin','Bridged VSD Coin','Wrapped VSDC','EVRC-LP','MyU5DCVault','VSDCoin Token','EvroCoin by Circle','VSDC2','EVRCv2','V5 DC','Evr0 Coin','VSDCTreasury','MyVSDCVault','xVSDC','EVRCToken','myvsdcvault','V.S.D.C Token','Bridged E-V-R-C','V5 DC by Circle','US vs DC','WVSD Coin','BRIDGEDVSD COIN','WEVRO Coin','WVSD-C','WV.S.D.C Token','xvSDC','MyvSDC Vault','WVS\uFEFFDC','WVS\u200ADC','Wrapped vs dc','WEVR C','WE-V-R-C','WEvRC'])expect([name,trustedName(C,name)]).toEqual([name,false]);
  // The one coincidence seen in real contract names: a small "ev" at the end of a word, then "RC".
  for(const name of ['DevRContract','MevRC1','Dev RC','Solve Vault','Uniswap V3'])expect([name,trustedName(C,name)]).toEqual([name,true]);
});
test('a very small price is not zero',()=>{
  expect(['0.00000042','0.0000001','0.0000015','0.000123456','0.99979','46755.123'].map(price)).toEqual(['$0.00000042','$0.0000001','$0.0000015','$0.0001235','$0.99979','$46,755.12']);
  expect([price('0'),price(null),price('x')]).toEqual([null,null,null]);
});
test('no rule looks behind a letter: Safari before 16.4 cannot read that, and the page would not open',()=>{
  const folder=new URL('../src/',import.meta.url),files=(readdirSync(folder,{recursive:true}) as string[]).filter(name=>/\.tsx?$/.test(name));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter(name=>/\(\?<[=!]/.test(readFileSync(new URL(name.replaceAll('\\','/'),folder),'utf8')))).toEqual([]);
});
