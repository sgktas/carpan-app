import {ARC_USDC,type WalletTransfer} from './arc-wallet';
import {ARC_ASSETS} from './arc-asset-transfers';
import type {ExplorerRow,LiveTx,TxMovement} from './chain-explorer';
import {partyName,toLiveTx} from './live-history';
import {trustedName,trustedToken} from './token-name';

/** Turns the explorer's answers into what the detail pages show. Nothing here reads or draws; what is missing stays null. */
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const digits=(value:unknown):string|null=>typeof value==='string'&&/^\d{1,100}$/.test(value)?value:null;
const whole=(value:unknown):number|null=>{const number=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;return typeof number==='number'&&Number.isSafeInteger(number)&&number>=0?number:null;};
const text=(value:unknown):string|null=>typeof value==='string'&&value?value:null;
/** Accepts a plain address or a party object. */
export const addressIn=(value:unknown):string|null=>{const given=typeof value==='string'?value:record(value).hash??record(value).address_hash;return typeof given==='string'&&/^0x[0-9a-f]{40}$/i.test(given)?given.toLowerCase():null;};
const hashIn=(value:unknown):string|null=>typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value)?value.toLowerCase():null;
const places=(value:unknown):number|null=>{const number=whole(value);return number!==null&&number<=36?number:null;};
/** Signs that draw nothing could hide a borrowed name. */
export const plainText=(value:unknown,most=24):string=>typeof value==='string'?[...value.replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800\u3164\u115F\u1160\uFFA0]/gu,'').trim()].slice(0,most).join('').trim():'';

/** A token as an answer names it. The name is the token's own claim, so `trusted` goes with it. */
export function tokenOf(value:unknown):Pick<TxMovement,'token'|'symbol'|'decimals'|'trusted'>|null{
  const given=record(value),token=addressIn(given)||addressIn(given.address),symbol=plainText(given.symbol);
  return token?{token,symbol,decimals:places(given.decimals),trusted:trustedToken(token,symbol)}:null;
}
/** The long name of a token or an NFT, or nothing: its owner chose it, so it is judged by itself, not by the symbol. */
export function longName(token:string,value:unknown):string{
  const given=record(value),name=plainText(given.name,60),symbol=plainText(given.symbol);
  return name&&name!==symbol&&trustedToken(token,symbol)&&trustedName(token,name)?name:'';
}
/** One row of a token transfer list; null when a part is missing, so the caller knows its list is not whole. */
export function movementOf(value:unknown):TxMovement|null{
  const row=record(value),token=tokenOf(row.token),total=record(row.total),from=addressIn(row.from),to=addressIn(row.to);
  if(!from||!to||!token)return null;
  const id=total.token_id??row.token_id,nftId=id===null||id===undefined?null:digits(String(id)),amount=digits(total.value??row.value);
  if(nftId===null&&(amount===null||(id!==null&&id!==undefined)))return null;
  return {...token,from,to,decimals:nftId!==null?null:total.decimals==null?token.decimals:places(total.decimals),raw:nftId===null?amount:null,nftId,...(nftId!==null&&amount!==null&&amount!=='1'?{quantity:amount}:{})};
}
/** A history row as a movement. */
export function historyMovement(item:WalletTransfer):TxMovement{const symbol=plainText(item.symbol);return {from:item.from,to:item.to,token:item.token,symbol,decimals:item.decimals,raw:item.raw,nftId:null,trusted:trustedToken(item.token,symbol)};}

const KNOWN_NAMES:Record<string,string>={[ARC_USDC.toLowerCase()]:'USDC',...Object.fromEntries(ARC_ASSETS.map(asset=>[asset.address,asset.symbol]))};
/** Names for the addresses of an answer, under the same rule as the live screen: a doubtful name gives way to the address. */
export function partyNames(parties:unknown[]):Record<string,string>{
  const names:Record<string,string>={};
  for(const party of parties){const address=addressIn(party),name=address&&partyName(address,party);if(address&&name)names[address]=name;}
  return {...names,...KNOWN_NAMES};
}

export type ReadTransaction={tx:LiveTx;/** null while it waits for a block */block:number|null;names:Record<string,string>;burnt:string|null;tip:string|null;/** false = `tx.fee` is only the most it may cost */feePaid:boolean;/** false = some movements are missing from `tx.movements` */complete:boolean};
export function transactionOf(detail:Record<string,unknown>,methods:Record<string,string>={}):ReadTransaction|null{
  const block=whole(detail.block_number),given=Array.isArray(detail.token_transfers)&&block!==null?detail.token_transfers:null,movements=given&&given.flatMap(item=>movementOf(item)||[]);
  const base=toLiveTx({id:'',title:'',address:null,from:addressIn(detail.from),to:addressIn(detail.to),hash:hashIn(detail.hash),token:null,symbol:'',raw:null,decimals:null,nftId:null,block:block??0,timestamp:text(detail.timestamp),status:null,data:detail},{movements:{},covered:[]},methods);
  if(!base)return null;
  return {tx:{...base,movements},block,names:partyNames([detail.from,detail.to,detail.created_contract,...list(given).flatMap(item=>[record(item).from,record(item).to])]),
    burnt:digits(detail.transaction_burnt_fee),tip:digits(detail.priority_fee),feePaid:block!==null&&record(detail.fee).type!=='maximum',complete:!!given&&movements!.length===given.length&&detail.token_transfers_overflow!==true};
}

export type ReadAddress={kind:'wallet'|'contract'|'token';/** The program a wallet lent its address to. */delegate:string|null;name:string|null;verified:boolean|null;
  proxy:{type:string;targets:{address:string;name:string|null}[]}|null;creator:string|null;creationTx:string|null;token:{type:string;symbol:string;name:string;decimals:number|null}|null};
export function addressOf(detail:Record<string,unknown>):ReadAddress{
  const address=addressIn(detail)||'',token=record(detail.token),type=text(detail.proxy_type),lent=type==='eip7702';
  const targets=list(detail.implementations).flatMap(item=>{const target=addressIn(item);return target?[{address:target,name:partyName(target,item)}]:[];});
  const isToken=!lent&&!!addressIn(token);
  return {kind:isToken?'token':detail.is_contract===true&&!lent?'contract':'wallet',delegate:lent?targets[0]?.address??null:null,name:partyName(address,detail),verified:typeof detail.is_verified==='boolean'?detail.is_verified:null,
    proxy:!lent&&type&&targets.length?{type,targets}:null,creator:addressIn(detail.creator_address_hash),creationTx:hashIn(detail.creation_transaction_hash),
    token:isToken?{type:text(token.type)||'',symbol:plainText(token.symbol),name:plainText(token.name,60),decimals:places(token.decimals)}:null};
}

/** Whether a proxy of this kind can be pointed at other code later; null = a kind we do not know. */
export const canChange=(proxyType:string):boolean|null=>/^(eip1967|eip1822|eip2535|master_copy|comptroller|basic_implementation)/.test(proxyType)?true:/^(eip1167|clone_with_immutable_arguments)$/.test(proxyType)?false:null;
/** What the loaded calls were for. In place of a method, `null` is a plain transfer and '' the deployment. */
export function callSummary(txs:LiveTx[]):{methods:[string|null,number][];failed:number;callers:number;seconds:number|null}{
  const counts=new Map<string|null,number>(),times=txs.flatMap(tx=>{const at=Date.parse(tx.timestamp||'');return Number.isFinite(at)?[at]:[];});
  for(const tx of txs){const key=tx.method||tx.selector||(tx.to?null:'');counts.set(key,(counts.get(key)||0)+1);}
  return {methods:[...counts].sort((a,b)=>b[1]-a[1]),failed:txs.filter(tx=>tx.ok===false).length,callers:new Set(txs.map(tx=>tx.from)).size,seconds:txs.length>1&&times.length===txs.length?(Math.max(...times)-Math.min(...times))/1000:null};
}

export type HolderShare={address:string;contract:boolean|null;raw:string;percent:number|null};
export function holderShares(rows:ExplorerRow[],supply:string|null):HolderShare[]{
  const total=BigInt(digits(supply)||0);
  return rows.flatMap(row=>{
    const address=row.address||row.from;if(!address||row.raw===null)return [];
    const {is_contract:contract,proxy_type:proxy}=record(row.data.address);
    return [{address,contract:proxy==='eip7702'?false:typeof contract==='boolean'?contract:null,raw:row.raw,percent:total?Number(BigInt(row.raw)*1_000_000n/total)/10_000:null}];
  });
}

export function usdcPeers(items:WalletTransfer[],most=5):{address:string;incoming:bigint;outgoing:bigint}[]{
  const peers=new Map<string,{address:string;incoming:bigint;outgoing:bigint}>();
  for(const item of items){
    if(item.token!==ARC_USDC||item.direction==='self')continue;
    const address=item.direction==='in'?item.from:item.to;if(/^0x0{40}$/.test(address))continue;
    const peer=peers.get(address)||{address,incoming:0n,outgoing:0n};
    if(item.direction==='in')peer.incoming+=BigInt(item.raw);else peer.outgoing+=BigInt(item.raw);peers.set(address,peer);
  }
  return [...peers.values()].sort((a,b)=>{const left=a.incoming+a.outgoing,right=b.incoming+b.outgoing;return right>left?1:right<left?-1:0;}).slice(0,most);
}

/** Balance after each change, oldest first, in USDC's own 6 decimals: the same scale as our hourly readings. */
export function balancePoints(rows:ExplorerRow[]):{at:number;raw:string}[]{
  return rows.flatMap(row=>{const at=Date.parse(row.timestamp||'');return row.raw!==null&&Number.isFinite(at)?[{at,raw:row.raw,block:row.block??0}]:[];}).sort((a,b)=>a.at-b.at||a.block-b.block).map(({at,raw})=>({at,raw:(BigInt(raw)/1_000_000_000_000n).toString()}));
}
