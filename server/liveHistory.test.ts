import {expect,test} from 'bun:test';
import type {ExplorerRow,LiveSnapshot,TxMovement} from '../src/chain-explorer';
import {mergeLive,nextHead,toLiveTx} from '../src/live-history';

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),IMPL='0x'+'c3'.repeat(20);
const hash=(n:number)=>'0x'+n.toString(16).padStart(64,'0');
const network={id:'5042',name:'Arc Mainnet',explorer:'https://explorer.arc.io',isTestnet:false,nativeSymbol:'USDC',nativeDecimals:18};
const row=(id:string,block:number|null,data:Record<string,unknown>,extra:Partial<ExplorerRow>={}):ExplorerRow=>({id,title:id,address:null,from:null,to:null,hash:null,token:null,symbol:'',raw:null,decimals:null,nftId:null,block,timestamp:'2026-12-23T07:57:18.000000Z',status:null,data,...extra});
const txRow=(n:number,block:number,data:Record<string,unknown>={},extra:Partial<ExplorerRow>={})=>row(`tx${n}`,block,{status:'ok',method:'run',raw_input:'0x12345678ffff',position:n,...data},{hash:hash(n),from:A,to:B,raw:'0',status:'ok',...extra});
const blockRow=(n:number,data:Record<string,unknown>={})=>row(`b${n}`,n,{transactions_count:2,gas_used:'21000',gas_used_percentage:0.07,size:629,...data});
const snapshot=(blocks:number[],txs:ExplorerRow[],extra:Partial<LiveSnapshot>={}):LiveSnapshot=>({network,blocks:blocks.map(n=>blockRow(n)),transactions:txs,stats:null,fetchedAt:'2026-12-23T07:57:20.000Z',source:'x',liveMs:5000,mode:'normal',failed:[],movements:{},movementBlocks:null,methods:{},...extra});
const moved:TxMovement[]=[{from:A,to:B,token:IMPL,symbol:'LINK',decimals:18,raw:'1',nftId:null,trusted:true}];
const known={movements:{[hash(1)]:moved},covered:[{from:10,to:20}]};

test('a row becomes a live transaction',()=>{
  const real=txRow(1,15,{status:'error',result:'awaiting_internal_transactions',method:'0x2f139e4f',raw_input:'0x2f139e4f00000000',value:'7',fee:{type:'actual',value:'10298692301813138'},gas_used:'363626',gas_limit:'1950000',gas_price:'28322211013',nonce:280661,position:0},{raw:'7',status:'error'});
  expect(toLiveTx(real,known,{'0x2f139e4f':'execute_route'})).toEqual({hash:hash(1),from:A,to:B,created:null,block:15,position:0,timestamp:real.timestamp,ok:false,selector:'0x2f139e4f',method:'execute_route',value:'7',fee:'10298692301813138',gasUsed:'363626',gasLimit:'1950000',gasPrice:'28322211013',nonce:280661,movements:moved});
});

test('only ok and error are results; the pending inner trace is not one',()=>{
  expect(toLiveTx(txRow(1,15,{status:'ok',result:'awaiting_internal_transactions'}),known,{})!.ok).toBe(true);
  for(const status of [null,'pending',undefined])expect(toLiveTx(txRow(1,15,{status}),known,{})!.ok).toBeNull();
});

test('missing pieces stay empty and an incomplete row is refused',()=>{
  const plain=toLiveTx(txRow(2,15,{method:null,raw_input:'0x'},{to:null}),known,{})!;
  expect(plain).toMatchObject({selector:null,method:null,to:null,fee:null,gasUsed:null,nonce:null});
  expect(toLiveTx(txRow(2,15,{created_contract:{hash:IMPL}},{to:null}),known,{})!.created).toBe(IMPL);
  // The backup source gives the code without the input.
  expect(toLiveTx(txRow(2,15,{method:'0xa9059cbb',raw_input:undefined}),known,{})).toMatchObject({selector:'0xa9059cbb',method:'0xa9059cbb'});
  expect(toLiveTx({...txRow(2,15),hash:null},known,{})).toBeNull();expect(toLiveTx({...txRow(2,15),block:null},known,{})).toBeNull();expect(toLiveTx({...txRow(2,15),from:null},known,{})).toBeNull();
});

test('no movement is claimed only for blocks that were read',()=>{
  expect(toLiveTx(txRow(9,15),known,{})!.movements).toEqual([]);
  expect(toLiveTx(txRow(9,21),known,{})!.movements).toBeNull();
});

test('snapshots join without repeats, newest first, within the limits',()=>{
  const range=(from:number,to:number)=>Array.from({length:to-from+1},(_,i)=>from+i);
  let history=mergeLive(null,snapshot(range(1,20),range(1,40).map(n=>txRow(n,Math.ceil(n/2)))));
  for(let step=1;step<10;step++)history=mergeLive(history,snapshot(range(step*10+1,step*10+20),range(step*20+1,step*20+40).map(n=>txRow(n,Math.ceil(n/2)))));
  expect(history.blocks).toHaveLength(60);expect(history.blocks[0].number).toBe(110);expect(history.blocks[59].number).toBe(51);
  expect(history.txs).toHaveLength(150);expect(history.txs[0].hash).toBe(hash(220));
  expect(new Set(history.txs.map(tx=>tx.hash)).size).toBe(150);
  expect(history.blocks[0]).toEqual({number:110,timestamp:'2026-12-23T07:57:18.000000Z',count:2,gasUsed:'21000',gasPercent:0.07,size:629});
});

test('later knowledge fills an older row and is never lost again',()=>{
  const first=mergeLive(null,snapshot([15],[txRow(1,15,{status:null,method:'0x12345678'})]));
  expect(first.txs[0]).toMatchObject({ok:null,movements:null,method:'0x12345678'});
  const second=mergeLive(first,snapshot([16],[txRow(1,15)].map(item=>({...item,data:{...item.data,method:'0x12345678'}})),{movements:{[hash(1)]:moved},movementBlocks:{from:10,to:16},methods:{'0x12345678':'run'}}));
  expect(second.txs[0]).toMatchObject({ok:true,movements:moved,method:'run'});
  // The row left the newest fifty; then the backup source, which knows less, repeats it.
  const third=mergeLive(second,snapshot([17],[txRow(2,17)]));
  expect(third.txs[1]).toMatchObject({ok:true,movements:moved,method:'run'});
  const fourth=mergeLive(third,snapshot([18],[txRow(1,15,{status:null,method:'0x12345678'})]));
  expect(fourth.txs.find(tx=>tx.hash===hash(1))).toMatchObject({ok:true,movements:moved,method:'run'});
});

test('a row outside the newest list gains its movements from a later snapshot too',()=>{
  const first=mergeLive(null,snapshot([15],[txRow(1,15),txRow(2,15)]));
  const second=mergeLive(first,snapshot([16],[],{movements:{[hash(1)]:moved},movementBlocks:{from:15,to:16}}));
  expect(second.txs.map(tx=>tx.movements)).toEqual([[],moved]);
});

test('missed blocks are left out, not invented, and movements follow the kept blocks',()=>{
  const first=mergeLive(null,snapshot([1,2],[],{movements:{[hash(1)]:moved},movementBlocks:{from:1,to:2}}));
  const second=mergeLive(first,snapshot([62,63],[],{movements:{[hash(5)]:moved},movementBlocks:{from:62,to:63}}));
  expect(second.blocks.map(block=>block.number)).toEqual([63,62,2,1]);
  expect(second.covered).toEqual([{from:1,to:2},{from:62,to:63}]);expect(Object.keys(second.movements)).toHaveLength(2);
  const later=mergeLive(second,{...snapshot([],[],{movementBlocks:{from:64,to:130}}),blocks:Array.from({length:60},(_,i)=>blockRow(i+71))});
  expect(later.blocks).toHaveLength(60);
  expect(later.movements).toEqual({});expect(later.covered).toEqual([{from:71,to:130}]);
});

test('a block that left the history is unread again, not without movements',()=>{
  const range=(from:number,to:number)=>Array.from({length:to-from+1},(_,i)=>from+i);
  let history=mergeLive(null,snapshot(range(1,20),[txRow(1,15)],{movements:{[hash(1)]:moved},movementBlocks:{from:1,to:20}}));
  for(let step=1;step<5;step++)history=mergeLive(history,snapshot(range(step*20+1,step*20+20),[],{movementBlocks:{from:step*20+1,to:step*20+20}}));
  expect(toLiveTx(txRow(1,15),history,{})!.movements).toBeNull();expect(toLiveTx(txRow(2,95),history,{})!.movements).toEqual([]);
  // On a quiet chain the newest transactions are older than the listed blocks; they were read all the same.
  expect(mergeLive(null,snapshot(range(100,110),[txRow(3,60)],{movementBlocks:{from:50,to:110}})).txs[0].movements).toEqual([]);
});

test('names prefer the program behind a proxy, wallets stay addresses',()=>{
  const party=(name:string|null,impl?:string|null)=>({name,implementations:impl===undefined?[]:[{name:impl,address_hash:IMPL}]});
  const at=(n:number)=>'0x'+n.toString(16).padStart(40,'0');
  const rows=[['TransparentUpgradeableProxy','FundsManagement'],['ERC1967Proxy',null],['Router',undefined],['BeaconProxy','Kernel'],['SafeL2',undefined],[null,undefined],['Swap\u202e\u0000Pool','x']].map(([name,impl],i)=>txRow(i+1,15,{to:party(name as string|null,impl as string|null|undefined)},{to:at(i+1)}));
  expect(mergeLive(null,snapshot([15],rows)).names).toEqual({[at(1)]:'FundsManagement',[at(3)]:'Router',[at(7)]:'SwapPool'});
});

test('a contract that calls itself USDC, an amount or an address is shown by its address',()=>{
  const at=(n:number)=>'0x'+n.toString(16).padStart(40,'0'),usdc='0x3600000000000000000000000000000000000000';
  const rows=['USDC','USD Coin','1.000.000 USDC','0x3600…0000','USDС','Uniswap V3 Router'].map((name,i)=>txRow(i+1,15,{to:{name}},{to:at(i+1)}));
  rows.push(txRow(9,15,{to:{name:'USDC'}},{to:usdc}));
  expect(mergeLive(null,snapshot([15],rows)).names).toEqual({[at(6)]:'Uniswap V3 Router',[usdc]:'USDC'});
});

test('the shown block walks to the newest one and jumps when far behind',()=>{
  expect(nextHead(100,110,500,500)).toBe(101);expect(nextHead(100,110,1600,500)).toBe(103);expect(nextHead(100,110,200,500)).toBe(100);
  expect(nextHead(109,110,5000,500)).toBe(110);expect(nextHead(110,110,5000,500)).toBe(110);
  expect(nextHead(100,121,500,500)).toBe(121);expect(nextHead(100,120,500,500)).toBe(101);
  expect(nextHead(100,110,500,0)).toBe(110);
});

test('a method called like a built-in of the language stays plain text',()=>{
  for(const name of ['constructor','__proto__','toString']){
    const first=mergeLive(null,snapshot([15],[txRow(1,15,{method:name})])),second=mergeLive(first,snapshot([16],[]));
    expect(second.txs[0].method).toBe(name);
  }
});

test('an answer from a server that does not know movements and method names yet still gives a history',()=>{
  const {movements:_,movementBlocks:__,methods:___,...older}=snapshot([15],[txRow(1,15,{method:'0x12345678'})]);
  const history=mergeLive(mergeLive(null,older as LiveSnapshot),older as LiveSnapshot);
  expect(history.txs[0]).toMatchObject({method:'0x12345678',movements:null});
});
