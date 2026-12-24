import {expect,test} from 'bun:test';
import {ARC_ASSETS} from '../src/arc-asset-transfers';
import {ARC_USDC,type WalletTransfer} from '../src/arc-wallet';
import {addressNames,balanceText,chooseWallet,filterLines,lineSentence,newSince,typedAddress,usdcPartners,walletLines} from '../src/wallet-page';

const ME=`0x${'1'.repeat(40)}`,ANN=`0x${'a'.repeat(40)}`,BEN=`0x${'b'.repeat(40)}`,POOL=`0x${'c'.repeat(40)}`,ZERO=`0x${'0'.repeat(40)}`;
const EURC=ARC_ASSETS[0].address,FAKE=`0x${'f'.repeat(40)}`;
const hash=(n:number)=>`0x${String(n).padStart(64,'0')}`;
let log=0;
function move(tx:number,from:string,to:string,raw:string|number,token=ARC_USDC,symbol='USDC',decimals=6):WalletTransfer{
  log++;return {id:`${hash(tx)}:${log}`,hash:hash(tx),logIndex:log,block:1000-tx,timestamp:'2026-12-24T09:00:00Z',from,to,token,symbol,decimals,raw:String(raw),direction:from===to?'self':to===ME?'in':'out'};
}
const eurc=(tx:number,from:string,to:string,raw:number)=>move(tx,from,to,raw,EURC,'EURC');
const fake=(tx:number,from:string,to:string,raw=5_000_000,symbol='USDC')=>move(tx,from,to,raw,FAKE,symbol);
const amounts=(items:{symbol:string;raw:string|null}[])=>items.map(item=>`${item.raw} ${item.symbol}`);

test('the wallet of the account comes first, then the one in the browser, then a remembered address',()=>{
  expect(chooseWallet({linked:ANN,connected:ANN,remembered:BEN})).toEqual({address:ANN,source:'account',other:null});
  expect(chooseWallet({linked:ANN,connected:BEN,remembered:null})).toEqual({address:ANN,source:'account',other:BEN});
  expect(chooseWallet({linked:null,connected:BEN,remembered:ANN})).toEqual({address:BEN,source:'browser',other:null});
  expect(chooseWallet({linked:null,connected:null,remembered:ANN})).toEqual({address:ANN,source:'look',other:null});
  expect(chooseWallet({linked:null,connected:null,remembered:null})).toBeNull();
});
test('the reader can turn to the browser wallet and back; a spelling with capitals is the same wallet',()=>{
  expect(chooseWallet({linked:ANN,connected:BEN,remembered:null,browser:true})).toEqual({address:BEN,source:'browser',other:ANN});
  expect(chooseWallet({linked:ANN,connected:null,remembered:null,browser:true})).toEqual({address:ANN,source:'account',other:null});
  expect(chooseWallet({linked:ANN,connected:`0x${'A'.repeat(40)}`,remembered:null,browser:true})).toEqual({address:ANN,source:'account',other:null});
});
test('a typed address is taken in small letters; a misspelled one is not taken',()=>{
  expect(typedAddress(`  ${ANN} `)).toBe(ANN);
  expect(typedAddress('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed')).toBe('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed');
  // One letter in the wrong case is how a mistyped address shows itself.
  expect(typedAddress('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1Beaed')).toBeNull();
  for(const wrong of ['','0x12',ANN.slice(2),`${ANN}0`,hash(1),'vitalik.eth'])expect(typedAddress(wrong)).toBeNull();
});

test('movements of one transaction are told once: what was given and what was got',()=>{
  const [swap,sent,came]=walletLines([move(1,ME,POOL,2_000_000),eurc(1,POOL,ME,1_800_000),move(2,ME,ANN,500_000),move(3,BEN,ME,700_000),move(3,BEN,ME,300_000)],ME,false);
  expect(swap).toMatchObject({kind:'swap',hash:hash(1)});expect(amounts(swap.gave)).toEqual(['2000000 USDC']);expect(amounts(swap.got)).toEqual(['1800000 EURC']);
  expect(sent).toMatchObject({kind:'out',parties:[ANN]});
  expect(came).toMatchObject({kind:'in',parties:[BEN]});expect(amounts(came.got)).toEqual(['1000000 USDC']);
});
test('change that comes back is taken off, and what only passed through is neither in nor out',()=>{
  const [paid,through,own]=walletLines([move(1,ME,POOL,1_000_000),move(1,POOL,ME,250_000),move(2,ANN,ME,900_000),move(2,ME,BEN,900_000),move(3,ME,ME,400_000)],ME,false);
  expect(paid.kind).toBe('out');expect(amounts(paid.gave)).toEqual(['750000 USDC']);
  expect(through.kind).toBe('through');expect(amounts(through.got)).toEqual(['900000 USDC']);expect(through.gave).toEqual([]);
  expect(own.kind).toBe('self');expect(amounts(own.got)).toEqual(['400000 USDC']);
});
test('minting and burning have no other side',()=>{
  const [born,gone]=walletLines([move(1,ZERO,ME,5),move(2,ME,ZERO,5)],ME,false);
  expect([born.kind,gone.kind]).toEqual(['mint','burn']);
});
test('a fake token stands on its own line, even inside a real transaction, and changes no real amount',()=>{
  const lines=walletLines([move(1,ME,ANN,1_000_000),fake(1,ME,BEN),fake(1,ANN,ME,7,'WEIRD​ COIN!')],ME,false);
  expect(lines.map(line=>line.kind)).toEqual(['out','warn','warn']);
  expect(amounts(lines[0].gave)).toEqual(['1000000 USDC']);expect(lines[0].parties).toEqual([ANN]);
  expect(lines[1]).toMatchObject({warning:{type:'copy',name:'USDC'},parties:[BEN],got:[]});expect(amounts(lines[1].gave)).toEqual(['5000000 USDC']);
  expect(lines[2].warning).toEqual({type:'name',name:null});
  expect(new Set(lines.map(line=>line.key)).size).toBe(3);
});
test('a record of zero in the real token moved nothing and is a warning too',()=>{
  const lines=walletLines([move(1,ME,ANN,0),move(2,ME,BEN,0),move(2,ANN,ME,5)],ME,false);
  expect(lines.map(line=>[line.kind,line.warning?.type??null])).toEqual([['warn','zero'],['in',null],['warn','zero']]);
  expect(lines[0]).toMatchObject({parties:[ANN]});expect(amounts(lines[0].gave)).toEqual(['0 USDC']);
});
test('newest first, whatever the order of the pages; a transaction cut by the end of the list says so',()=>{
  const items=[move(1,ANN,ME,1),move(2,ANN,ME,1),move(2,ANN,ME,1)];
  expect(walletLines([...items].reverse(),ME,false).map(line=>line.hash)).toEqual([hash(1),hash(2)]);
  expect(walletLines(items,ME,true).map(line=>line.cut)).toEqual([false,true]);expect(walletLines(items,ME,false).some(line=>line.cut)).toBe(false);
});

test('the direction buttons sort what is loaded',()=>{
  const lines=walletLines([move(1,ME,POOL,2),eurc(1,POOL,ME,2),move(2,ME,ANN,5),move(3,BEN,ME,7),fake(4,ME,ANN),move(5,ZERO,ME,5),move(6,ME,ME,5)],ME,false);
  const of=(direction:Parameters<typeof filterLines>[1])=>filterLines(lines,direction).map(line=>line.kind);
  expect(of('all')).toHaveLength(6);expect(of('in')).toEqual(['in','mint']);expect(of('out')).toEqual(['out','warn']);expect(of('swap')).toEqual(['swap']);
});

test('new since the last look is counted in transactions, without the fake ones',()=>{
  const lines=walletLines([move(1,ANN,ME,1),move(1,ANN,ME,1),fake(2,ANN,ME),move(3,ME,ANN,1),move(4,ME,ANN,1)],ME,false);
  expect(newSince(lines,{at:'',block:997},true)).toEqual({count:1,fake:1,atLeast:false});
  expect(newSince(lines,{at:'',block:999},true)).toEqual({count:0,fake:0,atLeast:false});
  expect(newSince(lines,null,true)).toBeNull();
});
test('when everything loaded is new there may be more of it',()=>{
  const lines=walletLines([move(1,ANN,ME,1),move(2,ANN,ME,1)],ME,true);
  expect(newSince(lines,{at:'',block:5},true)).toEqual({count:2,fake:0,atLeast:true});
  expect(newSince(lines,{at:'',block:5},false)).toEqual({count:2,fake:0,atLeast:false});
});

test('addresses that shorten to the same text are written longer until they differ',()=>{
  const a=`0x1234${'5'.repeat(32)}9999`,b=`0x1234${'6'.repeat(32)}9999`,c=`0x1234${'5'.repeat(20)}${'7'.repeat(12)}9999`;
  const two=addressNames([a,b,ANN]);expect(two[a]).toBe('0x12345555…9999');expect(two[b]).toBe('0x12346666…9999');expect(two[ANN]).toBeUndefined();
  const three=addressNames([a,b,c,a]);expect(new Set([three[a],three[b],three[c]]).size).toBe(3);expect(three[a].length).toBeGreaterThan(20);
  const d=`${a.slice(0,-5)}89999`;expect(addressNames([a,d])[a]).toBe(a);
});

test('partners count real USDC only, without the wallet itself or empty records',()=>{
  const items=[move(1,ME,ANN,5),move(2,ANN,ME,3),fake(3,ME,BEN),move(4,ME,POOL,0),eurc(5,ME,BEN,9),move(6,ZERO,ME,50)];
  expect(usdcPartners(items)).toEqual([{address:ANN,incoming:3n,outgoing:5n}]);
});

test('every line has a sentence; "you" is used only for the reader’s own wallet',()=>{
  const text=(items:WalletTransfer[],mine:boolean)=>lineSentence(walletLines(items,ME,false)[0],mine).template;
  expect(text([move(1,ME,ANN,5)],true)).toBe('{0} adresine {1} gönderdin');expect(text([move(1,ME,ANN,5)],false)).toBe('{0} adresine {1} gönderdi');
  expect(text([move(1,ANN,ME,5),move(1,BEN,ME,5)],true)).toBe('{0} adresten {1} geldi');
  expect(text([move(1,ME,ANN,5),move(1,ME,BEN,5)],true)).toBe('{0} adrese {1} gönderdin');
  expect(text([move(1,ME,POOL,5),eurc(1,POOL,ME,5)],true)).toBe('{0} verip {1} aldın');expect(text([move(1,ME,POOL,5),eurc(1,POOL,ME,5)],false)).toBe('{0} verip {1} aldı');
  // A fake record of sending is never told as something the reader did.
  expect(text([fake(1,ME,ANN)],true)).toBe('{0} adresine {1} gitmiş görünüyor');expect(text([fake(1,ANN,ME)],true)).toBe('{0} adresinden {1} gelmiş görünüyor');
});

test('a balance is never written larger than it is',()=>{
  const usdc=(raw:string)=>balanceText({raw,decimals:6,symbol:'USDC'},'tr-TR'),btc=(raw:string)=>balanceText({raw,decimals:8,symbol:'cirBTC'},'en-US');
  expect([usdc('0'),usdc('8000'),usdc('1999999'),usdc('1254300000')]).toEqual(['0','<0,01','1,99','1.254,30']);
  expect([btc('99'),btc('12345678')]).toEqual(['<0.000001','0.123456']);
});

// Any contract can write "Transfer(you, anyone, 1000 ABC)": a plain name proves nothing.
test('only a known token that left shows that the wallet acted; another token alone is told with a warning',()=>{
  const abc=(tx:number,from:string,to:string,raw=1_000)=>fake(tx,from,to,raw,'ABC');
  const sent=walletLines([abc(1,ME,BEN)],ME,false);
  expect(sent).toHaveLength(1);expect(sent[0]).toMatchObject({kind:'warn',warning:{type:'token',name:null},parties:[BEN]});
  expect(lineSentence(sent[0],true).template).toBe('{0} adresine {1} gitmiş görünüyor');
  expect(newSince(sent,{at:'2026-12-24T08:00:00.000Z',block:0},false)).toEqual({count:0,fake:1,atLeast:false});
  expect(walletLines([abc(1,ME,ZERO)],ME,false)[0].kind).toBe('warn');expect(walletLines([abc(1,ME,ME)],ME,false)[0].kind).toBe('warn');
  // Two unknown tokens can come from one hand: the one that left stays doubtful.
  expect(walletLines([abc(1,ME,BEN),move(1,BEN,ME,5,POOL,'XYZ')],ME,false).map(line=>line.kind)).toEqual(['in','warn']);
  // It came: nothing is said about what the reader did.
  expect(walletLines([abc(1,BEN,ME)],ME,false)[0]).toMatchObject({kind:'in',warning:null});
});
test('an unknown token against a known one: the known side is real, the other is told as a record',()=>{
  const abc=(tx:number,from:string,to:string)=>fake(tx,from,to,1_000,'ABC');
  const [bought,sold]=walletLines([move(1,ME,POOL,2_000_000),abc(1,POOL,ME),abc(2,ME,POOL),move(2,POOL,ME,1)],ME,false);
  expect(bought).toMatchObject({kind:'swap',unsure:false,warning:null});expect(lineSentence(bought,true).template).toBe('{0} verip {1} aldın');
  expect(sold).toMatchObject({kind:'swap',unsure:true,warning:null,parties:[]});expect(lineSentence(sold,true).template).toBe('Cüzdandan {0} çıktı, {1} girdi');
});
