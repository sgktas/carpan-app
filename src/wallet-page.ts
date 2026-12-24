import {isAddress} from 'viem';
import {ARC_USDC,type WalletTransfer,type WalletVisit} from './arc-wallet';
import {ARC_ASSETS} from './arc-asset-transfers';
import type {TxMovement} from './chain-explorer';
import {historyMovement,usdcPeers} from './entity-data';
import {amountText,nameWarning,netResult,shortAddress} from './tx-sentence';

/** What "My wallet" works out from the reader's wallets and from one list of token movements. Nothing here reads anything. */
export type WalletSource='account'|'browser'|'look';
export type ChosenWallet={address:string;source:WalletSource;/** The reader's other wallet: the browser's while the account's is shown, and the other way round. */other:string|null};
/** The verified wallet of the account, then the one connected in the browser, then an address remembered in it. `browser` = the reader asked for the browser's wallet. */
export function chooseWallet({linked,connected,remembered,browser=false}:{linked:string|null;connected:string|null;remembered:string|null;browser?:boolean}):ChosenWallet|null{
  const [account,here,typed]=[linked,connected,remembered].map(address=>address?.toLowerCase()||null),differs=!!account&&!!here&&account!==here;
  if(differs&&browser)return {address:here,source:'browser',other:account};
  if(account)return {address:account,source:'account',other:differs?here:null};
  return here?{address:here,source:'browser',other:null}:typed?{address:typed,source:'look',other:null}:null;
}
/** Capitals in an address are its spelling check: one that does not fit them was mistyped. */
export function typedAddress(input:string):string|null{const value=input.trim();return isAddress(value)?value.toLowerCase():null;}

const ZERO=`0x${'0'.repeat(40)}`;
export type LineWarning={type:'copy';/** The known name it borrows. */name:string}|{type:'name'|'zero'|'token';name:null};
export type WalletLine={key:string;hash:string;block:number;timestamp:string|null;kind:'in'|'out'|'swap'|'mint'|'burn'|'self'|'through'|'warn';
  gave:TxMovement[];got:TxMovement[];/** Who is on the other side; empty for a swap. */parties:string[];warning:LineWarning|null;/** A swap whose given side only an unknown token's own record tells. */unsure:boolean;/** The loaded list ends inside this transaction, so its sentence may lack a part. */cut:boolean};

const KNOWN=new Set<string>([ARC_USDC,...ARC_ASSETS.map(asset=>asset.address)]);
const others=(items:WalletTransfer[],side:'in'|'out')=>[...new Set(items.filter(item=>item.direction===side).map(item=>side==='in'?item.from:item.to))];
function groups<T>(items:T[],key:(item:T)=>string):T[][]{const found=new Map<string,T[]>();for(const item of items){const name=key(item),group=found.get(name);if(group)group.push(item);else found.set(name,[item]);}return [...found.values()];}
const added=(items:WalletTransfer[]):TxMovement[]=>groups(items,item=>item.token).map(group=>({...historyMovement(group[0]),raw:group.reduce((sum,item)=>sum+BigInt(item.raw),0n).toString()}));

/** Movements told by transaction, newest first. A token whose name cannot be trusted, and a record of zero, never mix with real amounts: each stands on a line of its own.
 * Any contract can write that its token left any wallet. Only a known token that left shows that the wallet acted; without one, an unknown token that left is a doubtful record too. */
export function walletLines(items:WalletTransfer[],self:string,/** The list goes on after these. */more:boolean):WalletLine[]{
  const txs=groups(items,item=>item.hash).sort((a,b)=>b[0].block-a[0].block),last=more?txs[txs.length-1]?.[0].hash:null;
  return txs.flatMap(tx=>{
    const {hash,block,timestamp}=tx[0],base={hash,block,timestamp,unsure:false,cut:hash===last},lines:WalletLine[]=[];
    const forged=(item:WalletTransfer):LineWarning|null=>{const warning=nameWarning(historyMovement(item));return warning?warning.values[0]?{type:'copy',name:warning.values[0]}:{type:'name',name:null}:BigInt(item.raw)===0n?{type:'zero',name:null}:null;};
    const known=tx.filter(item=>KNOWN.has(item.token)&&!forged(item)),acted=known.some(item=>item.direction==='out'),paid=known.some(item=>item.direction==='in');
    const unproven=(item:WalletTransfer)=>!acted&&item.direction!=='in'&&!KNOWN.has(item.token);
    const doubt=(item:WalletTransfer):LineWarning|null=>forged(item)||(unproven(item)&&!paid?{type:'token',name:null}:null);
    const real=tx.filter(item=>!doubt(item));
    if(real.length){
      const {gave,got}=netResult(real.map(historyMovement),self).lines[0],came=others(real.filter(item=>got.some(one=>one.token===item.token)),'in'),went=others(real.filter(item=>gave.some(one=>one.token===item.token)),'out');
      const only=(parties:string[])=>parties.length===1&&parties[0]===ZERO;
      const own=real.every(item=>item.direction==='self');
      lines.push({...base,key:hash,warning:null,...gave.length&&got.length?{kind:'swap',gave,got,parties:[],unsure:real.some(unproven)}
        :got.length?{kind:only(came)?'mint':'in',gave,got,parties:came}:gave.length?{kind:only(went)?'burn':'out',gave,got,parties:went}
        :{kind:own?'self':'through',gave:[],got:added(own?real:real.filter(item=>item.direction==='in')),parties:[]}});
    }
    for(const group of groups(tx.filter(doubt),item=>`${item.token}:${item.direction==='out'?'out':'in'}`)){
      const out=group[0].direction==='out',sum=added(group);
      lines.push({...base,cut:false,key:`${hash}:${group[0].token}:${out?'out':'in'}`,kind:'warn',gave:out?sum:[],got:out?[]:sum,parties:[...new Set(group.map(item=>out?item.to:item.from))],warning:doubt(group[0])});
    }
    return lines;
  });
}

export type Direction='all'|'in'|'out'|'swap';
export const filterLines=(lines:WalletLine[],direction:Direction)=>direction==='all'?lines:lines.filter(({kind,gave,got})=>
  kind!=='self'&&kind!=='through'&&(direction==='in'?got.length>0&&!gave.length:direction==='out'?gave.length>0&&!got.length:gave.length>0&&got.length>0));

export type NewLines={count:number;/** Lines with a warning, told apart. */fake:number;/** Everything loaded is new and the list goes on: there may be more. */atLeast:boolean};
export const isNew=(line:WalletLine,mark:WalletVisit['previous'])=>!!mark&&line.block>mark.block;
export function newSince(lines:WalletLine[],mark:WalletVisit['previous'],more:boolean):NewLines|null{
  if(!mark)return null;
  const fresh=lines.filter(line=>isNew(line,mark)),fake=fresh.filter(line=>line.warning).length;
  return {count:fresh.length-fake,fake,atLeast:more&&fresh.length>0&&fresh.length===lines.length};
}

/** Addresses that would be shortened to the same text, each written as long as it takes to tell them apart. */
export function addressNames(addresses:string[]):Record<string,string>{
  const names:Record<string,string>={};
  for(const twins of groups([...new Set(addresses)],shortAddress))if(twins.length>1)for(const address of twins){
    names[address]=address;
    for(let length=10;length<=34;length+=4)if(twins.every(other=>other===address||other.slice(0,length)!==address.slice(0,length))){names[address]=`${address.slice(0,length)}…${address.slice(-4)}`;break;}
  }
  return names;
}

export const usdcPartners=(items:WalletTransfer[],most=4)=>usdcPeers(items.filter(item=>item.token===ARC_USDC&&BigInt(item.raw)>0n),most);

/** A balance as the lists write amounts, but cut instead of rounded: nobody may read more than they hold. */
export function balanceText({raw,decimals,symbol}:{raw:string;decimals:number;symbol:string},locale:string):string{
  const value=BigInt(raw),step=10n**BigInt(Math.max(0,decimals-(symbol==='cirBTC'?6:2))),kept=value-value%step;
  return amountText({raw:String(value&&!kept?1n:kept),decimals,symbol},locale);
}

/** Turkish source texts; the English ones live in i18n/wallet-en.json. `you` only for the reader's own wallet, and never for a record that may be forged. */
export type LinePart='who'|'count'|'gave'|'got';
export function lineSentence({kind,gave,parties,unsure}:WalletLine,mine:boolean):{template:string;parts:LinePart[]}{
  const many=parties.length>1,other:LinePart=many?'count':'who';
  switch(kind){
    case 'swap':return {template:unsure?'Cüzdandan {0} çıktı, {1} girdi':mine?'{0} verip {1} aldın':'{0} verip {1} aldı',parts:['gave','got']};
    case 'in':return {template:many?'{0} adresten {1} geldi':'{0} adresinden {1} geldi',parts:[other,'got']};
    case 'out':return {template:many?mine?'{0} adrese {1} gönderdin':'{0} adrese {1} gönderdi':mine?'{0} adresine {1} gönderdin':'{0} adresine {1} gönderdi',parts:[other,'gave']};
    case 'mint':return {template:'{0} basıldı',parts:['got']};
    case 'burn':return {template:'{0} yakıldı',parts:['gave']};
    case 'self':return {template:'Cüzdanın kendisine {0} gönderildi',parts:['got']};
    case 'through':return {template:'{0} aynı işlemde girip çıktı',parts:['got']};
    case 'warn':return gave.length?{template:many?'{0} adrese {1} gitmiş görünüyor':'{0} adresine {1} gitmiş görünüyor',parts:[other,'gave']}:{template:many?'{0} adresten {1} gelmiş görünüyor':'{0} adresinden {1} gelmiş görünüyor',parts:[other,'got']};
  }
}
