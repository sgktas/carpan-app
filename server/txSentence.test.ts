import {expect,test} from 'bun:test';
import {ARC_ASSETS} from '../src/arc-asset-transfers';
import type {LiveTx,TxMovement} from '../src/chain-explorer';
import {TEMPLATES,describeTransaction,failureReason,groupRepeats,groupSentence,movementText,nameWarning,type TxSentence} from '../src/tx-sentence';
import dictionary from '../src/i18n/terminal-en.json';
import {shapeMovements} from './arcMovements';
import sample from './fixtures/arc-live-20261222.json';

const shaped=shapeMovements(sample.logs,new Map(Object.entries(sample.tokens as Record<string,{symbol:string;decimals:number|null}>)));
const txs=(sample.transactions as LiveTx[]).map(tx=>({...tx,movements:shaped[tx.hash]||[]}));
const short=(address:string)=>`${address.slice(0,6)}…${address.slice(-4)}`;
const plain=(sentence:TxSentence,locale='tr-TR')=>(locale==='tr-TR'?sentence.template:(dictionary as Record<string,string>)[sentence.template]).replace(/\{(\d)\}/g,(_,i)=>{
  const part=sentence.parts[Number(i)];return part.type==='address'?short(part.address):part.type==='count'?String(part.value):movementText(part.movement,locale);});
const say=(tx:LiveTx,locale?:string)=>plain(describeTransaction(tx),locale);
const named=(method:string)=>txs.filter(tx=>tx.method===method&&tx.ok).map(tx=>say(tx));

const A='0x'+'a1'.repeat(20),B='0x'+'b2'.repeat(20),C='0x'+'c3'.repeat(20),ZERO='0x'+'0'.repeat(40),USDC='0x3600000000000000000000000000000000000000';
const move=(from:string,to:string,extra:Partial<TxMovement>={}):TxMovement=>({from,to,token:USDC,symbol:'USDC',decimals:18,raw:'5000000000000000000',nftId:null,trusted:true,...extra});
const tx=(extra:Partial<LiveTx>={}):LiveTx=>({hash:'0x'+'1'.repeat(64),from:A,to:B,created:null,block:1,position:0,timestamp:null,ok:true,selector:'0x12345678',method:'run',value:'0',fee:null,gasUsed:null,gasLimit:null,gasPrice:null,nonce:null,movements:[],...extra});

test('the approved example sentences come out word for word',()=>{
  expect(named('exec')).toContain('0x4caa…379a 309.365,64 ARCLIGHT verip 11,02 USDC aldı');
  expect(named('vaultBundlesV1Deposit').some(text=>text.endsWith('3,30 USDC yatırıp 3,253267 bbqUSDC aldı'))).toBe(true);
  expect(named('receiveMessage')).toContain('Köprüden 0xc448…9986 adresine 772,84 USDC geldi');
  expect(named('aggregate')).toContain('0x7777…00ee için 499.614,76 USDC basıldı');
});

test('the 190 recorded transactions fall into the approved kinds',()=>{
  const counts:Record<string,number>={};for(const item of txs){const {kind}=describeTransaction(item);counts[kind]=(counts[kind]||0)+1;}
  expect(counts).toEqual({call:100,move:38,swap:23,deposit:1,send:8,mint:6,receive:4,many:3,approve:3,liquidity:2,bridge:2});
});

test('a failed transaction never claims that money moved',()=>{
  for(const selector of [null,'0x12345678'])expect(say(tx({ok:false,selector,method:selector&&'run',value:'9',movements:[move(A,B)]}))).toBe(`${short(A)}, ${short(B)} kontratını çağırdı ama işlem başarısız oldu`);
  expect(say(tx({ok:false,to:null}))).toBe(`${short(A)} yeni bir kontrat kuramadı, işlem başarısız oldu`);
});

test('an unknown result is not told as success or failure',()=>{
  expect(say(tx({ok:null}))).toBe(`${short(A)}, ${short(B)} kontratını çağırdı`);
  expect(say(tx({ok:null,selector:null,method:null,value:'5000000000000000000'}))).toBe(`${short(A)}, ${short(B)} adresine bir işlem gönderdi`);
  expect(say(tx({ok:null,method:'approve'}))).toBe(`${short(A)}, ${short(B)} kontratını çağırdı`);
  expect(say(tx({ok:null,to:null}))).toBe(`${short(A)} bir kontrat kurulumu gönderdi`);
  // A record in the log exists only when the transaction went through.
  expect(say(tx({ok:null,movements:[move(A,B)]}))).toBe(`${short(A)}, ${short(B)} adresine 5,00 USDC gönderdi`);
});

test('unread movements leave the plain call sentence',()=>{
  expect(describeTransaction(tx({movements:null})).kind).toBe('call');
});

test('a borrowed name never cancels out against the real token',()=>{
  const fake={token:C,symbol:'USDC',decimals:6,raw:'5000000',trusted:false};
  const sentence=describeTransaction(tx({movements:[move(A,B),move(B,A,fake)]}));
  expect(sentence.kind).toBe('swap');
  expect(plain(sentence)).toBe(`${short(A)} 5,00 USDC verip 5,00 USDC (${short(C)}) aldı`);
});

test('only a known asset is described as arriving by bridge',()=>{
  const eurc={token:ARC_ASSETS[0].address as string,symbol:'EURC',decimals:6,raw:'1000000'};
  expect(describeTransaction(tx({method:'receiveMessage',movements:[move(ZERO,C,eurc)]})).kind).toBe('bridge');
  expect(describeTransaction(tx({method:'receiveMessage',movements:[move(ZERO,C,{token:C,symbol:'FREE'})]})).kind).toBe('mint');
});

test('amounts follow the language, NFTs show their number, unknown values a dash',()=>{
  expect(movementText(move(A,B,{raw:'1234567000000000000000'}),'en-US')).toBe('1,234.57 USDC');
  expect(movementText(move(A,B,{raw:'1000000000000'}),'tr-TR')).toBe('<0,01 USDC');
  expect(movementText(move(A,B,{token:C,symbol:'ART',decimals:null,raw:null,nftId:'77'}),'tr-TR')).toBe('ART #77');
  expect(movementText(move(A,B,{token:C,symbol:'',decimals:null,raw:'5'}),'tr-TR')).toBe(`— ${short(C)}`);
  expect(movementText(move(A,B,{token:C,symbol:'LINK',raw:'1500000000000000000'}),'tr-TR')).toBe('1,5 LINK');
});

test('repeated calls collapse into one row, newest first',()=>{
  const newest=[...txs].sort((a,b)=>b.block-a.block||(b.position||0)-(a.position||0));
  expect(groupRepeats(newest.slice(0,100))).toHaveLength(57);
  const all=groupRepeats(txs);
  expect(all).toHaveLength(111);
  expect(all.flatMap(group=>group.items)).toHaveLength(190);
  expect(all[0].items[0].hash).toBe(newest[0].hash);
  const big=all.reduce((a,b)=>b.items.length>a.items.length?b:a),count=big.items.length;
  expect(plain(groupSentence(big.items))).toContain(`kontratını ${count} kez çağırdı`);
});

test('rows that carry or may carry an amount never collapse',()=>{
  const twice=(extra:Partial<LiveTx>)=>groupRepeats([tx({hash:'a',...extra}),tx({hash:'b',...extra})]).length;
  expect(twice({})).toBe(1);expect(twice({ok:false})).toBe(1);expect(twice({ok:false,movements:null})).toBe(1);
  expect(twice({movements:[move(A,B)]})).toBe(2);
  expect(twice({movements:null})).toBe(2);
  expect(twice({ok:null})).toBe(2);
});

test('a failure reason is a code, a text, or nothing',()=>{
  expect(failureReason('0xd39d1dda'+'0'.repeat(64))).toEqual({type:'code',code:'0xd39d1dda'});
  expect(failureReason({raw:'0xd39d1dda'})).toEqual({type:'code',code:'0xd39d1dda'});
  expect(failureReason('succeeded to fail')).toEqual({type:'text',text:'succeeded to fail'});
  // Error(string)
  expect(failureReason('0x08c379a0'+(32).toString(16).padStart(64,'0')+(4).toString(16).padStart(64,'0')+Buffer.from('dolu').toString('hex').padEnd(64,'0'))).toEqual({type:'text',text:'dolu'});
  expect(failureReason({method_call:'Error(string reason)',parameters:[{value:'dolu'}]})).toEqual({type:'text',text:'dolu'});
  for(const empty of [null,undefined,'','0x',{},5])expect(failureReason(empty)).toEqual({type:'none'});
  expect(failureReason('a\u202eb'+'x'.repeat(300))).toEqual({type:'text',text:('ab'+'x'.repeat(300)).slice(0,160)});
});

test('every sentence exists in English with the same places',()=>{
  const english=dictionary as Record<string,string>,places=(text:string)=>[...text.matchAll(/\{\d\}/g)].map(String).sort();
  for(const template of Object.values(TEMPLATES)){expect(english[template]).toBeTruthy();expect(places(english[template])).toEqual(places(template));}
  const exec=txs.find(item=>item.method==='exec'&&say(item).includes('ARCLIGHT'))!;
  expect(say(exec,'en-US')).toBe('0x4caa…379a swapped 309,365.64 ARCLIGHT for 11.02 USDC');
});

test('a token that borrows a known name says so; another odd name asks to look at the address',()=>{
  const fake=move(A,B,{token:C,trusted:false});
  expect(nameWarning(fake)).toEqual({text:'Bilinen {0} değil',values:['USDC']});
  expect(nameWarning({...fake,symbol:' usdc '})).toEqual({text:'Bilinen {0} değil',values:['USDC']});
  expect(nameWarning({...fake,symbol:'UЅDC'})).toEqual({text:'Token adı doğrulanamadı',values:[]});
  expect(nameWarning({...fake,symbol:'LINK',trusted:true})).toBeNull();
});
