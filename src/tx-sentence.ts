import {ARC_ASSETS} from './arc-asset-transfers';
import type {LiveTx,TxMovement} from './chain-explorer';

/** Tells what a live transaction did, from its call and its token movements. When the movements leave a doubt, only the call is told. */
export type SentencePart={type:'address';address:string}|{type:'amount';movement:TxMovement}|{type:'count';value:number};
export type TxSentence={kind:'call'|'create'|'send'|'approve'|'bridge'|'liquidity'|'swap'|'deposit'|'receive'|'move'|'mint'|'burn'|'many';template:string;parts:SentencePart[]};

/** What stands where a method would, when none was called. */
export const plainCall=(tx:Pick<LiveTx,'to'>)=>tx.to?'Düz transfer':'Kontrat kurulumu';

/** Turkish source texts; the English ones live in i18n/terminal-en.json. */
export const TEMPLATES={
  call:'{0}, {1} kontratını çağırdı',
  callFailed:'{0}, {1} kontratını çağırdı ama işlem başarısız oldu',
  callTimes:'{0}, {1} kontratını {2} kez çağırdı',
  callTimesFailed:'{0}, {1} kontratını {2} kez çağırdı, hepsi başarısız',
  submitted:'{0}, {1} adresine bir işlem gönderdi',
  create:'{0} yeni bir kontrat kurdu',
  createFailed:'{0} yeni bir kontrat kuramadı, işlem başarısız oldu',
  createSubmitted:'{0} bir kontrat kurulumu gönderdi',
  send:'{0}, {1} adresine {2} gönderdi',
  approve:'{0}, {1} üzerinde kullanım izni verdi',
  bridge:'Köprüden {0} adresine {1} geldi',
  liquidity:'{0} likiditeye {1} ve {2} ekledi',
  swap:'{0} {1} verip {2} aldı',
  deposit:'{0} {1} yatırıp {2} aldı',
  receive:'{0} {1} aldı',
  receiveTwo:'{0} {1} ve {2} aldı',
  move:'{0} adresinden {1} adresine {2} geçti',
  mint:'{0} için {1} basıldı',
  burn:'{0} adresindeki {1} yakıldı',
  one:'{0}, {1} kontratını çağırdı, bir token hareketi oldu',
  many:'{0}, {1} kontratını çağırdı, {2} token hareketi oldu',
} as const;

const ZERO='0x0000000000000000000000000000000000000000',USDC='0x3600000000000000000000000000000000000000';
const KNOWN=new Set<string>([USDC,...ARC_ASSETS.map(asset=>asset.address)]);
const APPROVE='0x095ea7b3',RECEIVE_MESSAGE='0x57ecfd28';
const who=(address:string):SentencePart=>({type:'address',address}),what=(movement:TxMovement):SentencePart=>({type:'amount',movement});
const tell=(kind:TxSentence['kind'],name:keyof typeof TEMPLATES,...parts:SentencePart[]):TxSentence=>({kind,template:TEMPLATES[name],parts});

const sizeOf=(item:TxMovement)=>item.nftId===null?BigInt(item.raw||0):BigInt(item.quantity??1);
type Side={asset:string;movement:TxMovement;value:bigint};
/** What each address gave (−1) and got (1) in total. An asset is a token address, or one NFT of it; the name plays no part. */
function balances(movements:TxMovement[],withZero=false){
  const assets=new Map<string,TxMovement>(),born=new Set<string>(),net=new Map<string,Map<string,bigint>>();
  for(const item of movements){
    const asset=item.token+(item.nftId===null?'':`#${item.nftId}`),value=sizeOf(item);
    if(!assets.has(asset))assets.set(asset,item);
    if(item.from===ZERO)born.add(asset);
    for(const [address,change] of [[item.from,-value],[item.to,value]] as const)if(withZero||address!==ZERO){
      const own=net.get(address)||new Map<string,bigint>();net.set(address,own);own.set(asset,(own.get(asset)||0n)+change);
    }
  }
  const side=(address:string,sign:1|-1):Side[]=>[...net.get(address)||[]].filter(([,value])=>sign>0?value>0n:value<0n).map(([asset,value])=>{
    const size=value<0n?-value:value,item=assets.get(asset)!;
    return {asset,value:size,movement:{...item,...(sign>0?{to:address}:{from:address}),raw:item.nftId===null?size.toString():null,...(item.quantity!==undefined||size>1n&&item.nftId!==null?{quantity:size.toString()}:{})}};
  });
  return {assets,born,addresses:[...net.keys()],side};
}

/** Who gave what and who got what in the end, the sender first. An address that kept nothing is only named; the zero address stands for minting and burning. */
export function netResult(movements:TxMovement[],sender:string):{lines:{address:string;gave:TxMovement[];got:TxMovement[]}[];through:string[]}{
  const real=movements.filter(item=>sizeOf(item)>0n);if(!real.length)return {lines:[],through:[]};
  const {addresses,side}=balances(real,true),all=[sender,...addresses.filter(address=>address!==sender)].map(address=>({address,gave:side(address,-1).map(item=>item.movement),got:side(address,1).map(item=>item.movement)}));
  const rank=(line:typeof all[number])=>line.address===ZERO?-1:line.gave.length+line.got.length,[first,...rest]=all;
  return {lines:[first,...rest.filter(line=>line.gave.length||line.got.length).sort((a,b)=>rank(b)-rank(a))],through:rest.filter(line=>!line.gave.length&&!line.got.length).map(line=>line.address)};
}

function describeMovements(tx:LiveTx,to:string,movements:TxMovement[]):TxSentence{
  const {from}=tx,{assets,born,addresses,side}=balances(movements),fungible=(item:Side)=>item.movement.nftId===null;
  const only=assets.size===1;
  if((tx.method==='receiveMessage'||tx.selector===RECEIVE_MESSAGE)&&only&&KNOWN.has(movements[0].token)&&movements.every(item=>item.from===ZERO)){
    // A small second mint is the relayer's fee; the sentence is about the largest one.
    const best=addresses.flatMap(address=>side(address,1).map(item=>({address,item}))).sort((a,b)=>b.item.value>a.item.value?1:b.item.value<a.item.value?-1:0)[0];
    if(best)return tell('bridge','bridge',who(best.address),what(best.item.movement));
  }
  const gave=side(from,-1),got=side(from,1);
  if(/^(mint|increaseLiquidity|addLiquidity)$/.test(tx.method||'')&&gave.length===2&&gave.every(fungible))return tell('liquidity','liquidity',who(from),...gave.map(item=>what(item.movement)));
  for(const address of [from,to]){
    const paid=side(address,-1),taken=side(address,1);
    if(paid.length===1&&taken.length===1&&fungible(paid[0])&&fungible(taken[0])){const kind=born.has(taken[0].asset)?'deposit':'swap';return tell(kind,kind,who(address),what(paid[0].movement),what(taken[0].movement));}
  }
  if(got.length&&!gave.length&&got.length<3)return tell('receive',got.length===1?'receive':'receiveTwo',who(from),...got.map(item=>what(item.movement)));
  if(only){
    const senders=addresses.filter(address=>side(address,-1).length),receivers=addresses.filter(address=>side(address,1).length);
    if(senders.length===1&&receivers.length===1){
      const amount=what({...side(receivers[0],1)[0].movement,from:senders[0]});
      return senders[0]===from?tell('send','send',who(from),who(receivers[0]),amount):tell('move','move',who(senders[0]),who(receivers[0]),amount);
    }
    if(!senders.length&&receivers.length===1)return tell('mint','mint',who(receivers[0]),what(side(receivers[0],1)[0].movement));
    if(senders.length===1&&!receivers.length)return tell('burn','burn',who(senders[0]),what(side(senders[0],-1)[0].movement));
  }
  return movements.length===1?tell('many','one',who(from),who(to)):tell('many','many',who(from),who(to),{type:'count',value:movements.length});
}

export function describeTransaction(tx:LiveTx):TxSentence{
  const {from,to}=tx,movements=tx.movements||[],plain=!tx.selector&&!tx.method;
  // Only a transaction that went through leaves records, so they settle a result that is not known yet.
  const done=tx.ok===true||(tx.ok===null&&movements.length>0);
  if(!to)return tell('create',tx.ok===false?'createFailed':done?'create':'createSubmitted',who(from));
  if(tx.ok===false)return tell('call','callFailed',who(from),who(to));
  if(!done)return tell('call',plain?'submitted':'call',who(from),who(to));
  if(plain)return tell('send','send',who(from),who(to),what({from,to,token:USDC,symbol:'USDC',decimals:18,raw:tx.value,nftId:null,trusted:true}));
  if(tx.method==='approve'||tx.selector===APPROVE)return tell('approve','approve',who(from),who(to));
  return movements.length?describeMovements(tx,to,movements):tell('call','call',who(from),who(to));
}

/** Newest first. Equal calls (same sender, contract, method and result) share a row; a row that carries or may carry an amount stands alone. */
export function groupRepeats(txs:LiveTx[]):{key:string;items:LiveTx[]}[]{
  const groups=new Map<string,LiveTx[]>();
  for(const tx of [...txs].sort((a,b)=>b.block-a.block||(b.position??0)-(a.position??0))){
    const repeatable=describeTransaction(tx).kind==='call'&&(tx.ok===false||(tx.ok===true&&tx.movements!==null));
    const key=repeatable?[tx.from,tx.to,tx.selector||tx.method||'',tx.ok].join('|'):tx.hash,items=groups.get(key);
    if(items)items.push(tx);else groups.set(key,[tx]);
  }
  return [...groups].map(([key,items])=>({key,items}));
}

export function groupSentence(items:LiveTx[]):TxSentence{
  const [first]=items;
  if(items.length<2||!first.to)return describeTransaction(first);
  return tell('call',first.ok===false?'callTimesFailed':'callTimes',who(first.from),who(first.to),{type:'count',value:items.length});
}

const clean=(text:string)=>[...text.replace(/\p{C}/gu,'').trim()].slice(0,160).join('');
/** Error(string): the contract wrote a sentence, packed as offset, length and text. */
function packedText(hex:string):string{
  const size=Number.parseInt(hex.slice(74,138),16);
  if(!(size>0&&size<=2000))return '';
  const bytes=(hex.slice(138,138+size*2).match(/../g)||[]).map(pair=>Number.parseInt(pair,16));
  return clean(new TextDecoder().decode(new Uint8Array(bytes)));
}
export function failureReason(raw:unknown):{type:'none'}|{type:'code';code:string}|{type:'text';text:string}{
  if(raw&&typeof raw==='object'){
    const {parameters,raw:inner,method_call:call}=raw as {parameters?:unknown;raw?:unknown;method_call?:unknown},first=Array.isArray(parameters)?(parameters[0] as {value?:unknown}|undefined)?.value:undefined;
    if(typeof call==='string'&&call)return {type:'text',text:clean(call.startsWith('Error(')&&typeof first==='string'?first:call)};
    return typeof inner==='string'?failureReason(inner):{type:'none'};
  }
  if(typeof raw!=='string')return {type:'none'};
  if(/^0x[0-9a-f]{8,}$/i.test(raw)){
    const text=raw.toLowerCase().startsWith('0x08c379a0')?packedText(raw):'';
    return text?{type:'text',text}:{type:'code',code:raw.slice(0,10).toLowerCase()};
  }
  const text=raw==='0x'?'':clean(raw);
  return text?{type:'text',text}:{type:'none'};
}

const MONEY=new Set(['USDC','EURC','AUSD','AEUR','AGBP']);
export const shortAddress=(address:string)=>`${address.slice(0,6)}…${address.slice(-4)}`;
/** Amount without its token, to read quickly: two decimals for currencies and large sums, up to six for the rest. */
export function amountText({raw,decimals,symbol}:Pick<TxMovement,'raw'|'decimals'|'symbol'>,locale:string):string{
  if(raw===null||decimals===null||!/^\d+$/.test(raw))return '—';
  const [group,point]=locale.startsWith('tr')?['.',',']:[',','.'],value=BigInt(raw),money=MONEY.has(symbol);
  if(!value)return '0';
  const places=Math.min(decimals,money||value>=1000n*10n**BigInt(decimals)?2:6),step=10n**BigInt(decimals-places),rounded=(value+step/2n)/step;
  if(!rounded)return `<0${point}${'0'.repeat(places-1)}1`;
  const digits=rounded.toString().padStart(places+1,'0'),cut=digits.length-places,fraction=money?digits.slice(cut):digits.slice(cut).replace(/0+$/,'');
  return digits.slice(0,cut).replace(/\B(?=(\d{3})+(?!\d))/g,group)+(fraction?point+fraction:'');
}
/** A token without a name, or with a borrowed one, is told with its address. */
export function tokenLabel({symbol,token,trusted}:Pick<TxMovement,'symbol'|'token'|'trusted'>):string{
  return !symbol?shortAddress(token):trusted?symbol:`${symbol} (${shortAddress(token)})`;
}
export function movementText(movement:TxMovement,locale:string):string{
  return movement.nftId!==null?`${movement.quantity&&movement.quantity!=='1'?`${movement.quantity} × `:''}${tokenLabel(movement)} #${movement.nftId}`:`${amountText(movement,locale)} ${tokenLabel(movement)}`;
}

const NAMES=['USDC',...ARC_ASSETS.map(asset=>asset.symbol)];
/** What to say beside a token whose name must not be taken at its word. */
export function nameWarning({symbol,trusted}:Pick<TxMovement,'symbol'|'trusted'>):{text:string;values:string[]}|null{
  if(trusted)return null;
  const name=NAMES.find(known=>known.toLowerCase()===symbol.trim().toLowerCase());
  return name?{text:'Bilinen {0} değil',values:[name]}:{text:'Token adı doğrulanamadı',values:[]};
}
