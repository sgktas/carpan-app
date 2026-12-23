import type {CSSProperties,ReactNode} from 'react';
import {ArrowRight,CircleCheck,CircleHelp,CircleX} from 'lucide-react';
import {Link} from 'react-router-dom';
import {displayRaw} from '../../../arc-wallet';
import type {ExplorerResult,ExplorerRow,LiveTx,TxMovement} from '../../../chain-explorer';
import {addressIn,partyNames} from '../../../entity-data';
import {addressUrl,nftUrl,txUrl} from '../../../entity-routes';
import {getLocale,t} from '../../../i18n/index';
import {amountText,describeTransaction,plainCall,tokenLabel} from '../../../tx-sentence';
import {NameWarning,SentenceText} from '../live/SentenceText';
import {AddressLink,Empty,Failed,RawRecord,SourceLine,Waiting,type Names} from './frame';
import {shortTime,usdc,whole} from './format';
import type {Pages} from './reads';

export const ZERO='0x0000000000000000000000000000000000000000';
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};

/** A list whose columns fold into two lines on a phone. A head that starts with ">" stands on the right, like its numbers. */
export function Rows({cols,heads,status,children}:{cols:string;heads:string[];/** The rows begin with a result sign. */status?:boolean;children:ReactNode}){
  return <div className={`en-rows${status?' has-status':''}`} style={{'--en-c':cols} as CSSProperties}>
    <div className="en-heads" aria-hidden="true">{heads.map((head,index)=><span key={index} className={head.startsWith('>')?'is-number':undefined}>{head.replace('>','')}</span>)}</div>
    <ul>{children}</ul>
  </div>;
}
/** The column's name beside a number: heard always, seen on a phone, where the column heads are gone. */
export const Label=({children}:{children:string})=><span className="en-label">{children}: </span>;
/** The time of a row whose time column a phone has no room for. */
export const PhoneTime=({value}:{value:string|null})=><span className="en-phone"> {shortTime(value)}</span>;
/** Marks what came since the reader last looked. */
export const Fresh=({block,seen}:{block:number|null;seen?:number|null})=>typeof seen==='number'&&block!==null&&block>seen?<span className="en-new">{t('yeni')}</span>:null;
export const OpenTx=({hash,wallet}:{hash:string|null;wallet?:string})=>hash?<Link className="en-open" to={txUrl(hash,{wallet})} title={hash} aria-label={t('İşlemi aç')}><ArrowRight size={16} aria-hidden="true"/></Link>:<span className="en-open"/>;
export function Result({ok}:{ok:boolean|null}){
  const Icon=ok===null?CircleHelp:ok?CircleCheck:CircleX;
  return <span className={`en-result${ok===false?' is-bad':ok?' is-good':''}`}><Icon size={16} role="img" aria-label={ok===null?t('Durum bilinmiyor'):ok?t('Başarılı'):t('Başarısız')}/></span>;
}
/** The sender or receiver of a movement; the zero address is no one. */
export const Party=({address,names,self,end}:{address:string;names:Names;self?:string;end:'from'|'to'})=>address===ZERO?<span title={address}>{end==='from'?t('Yeni basım'):t('Yakım')}</span>:<AddressLink address={address} names={names} self={self}/>;
/** An amount whose token leads to its own page; one NFT leads to that NFT. */
export function MoveAmount({movement,self,exact}:{movement:TxMovement;self?:string;/** Every digit of a currency, where the rows add up to a sum. */exact?:boolean}){
  const {nftId,quantity,token}=movement,label=tokenLabel(movement),nft=nftId!==null;
  return <>{nft?quantity&&quantity!=='1'?`${whole(quantity)} × `:'':`${exact&&movement.raw!==null&&movement.decimals!==null&&movement.decimals<=6?displayRaw(movement.raw,movement.decimals):amountText(movement,getLocale())} `}{!nft&&token===self?label:<Link className="en-token" to={nft?nftUrl(token,nftId):addressUrl(token)} title={token}>{label}{nft&&` #${nftId.length>14?`${nftId.slice(0,6)}…${nftId.slice(-4)}`:nftId}`}</Link>}<NameWarning movement={movement}/></>;
}
const Arrow=()=><span className="en-arrow" aria-hidden="true"><ArrowRight size={14}/></span>;

export const MovementRows=({movements,names}:{movements:TxMovement[];names:Names})=><Rows cols="minmax(0,1fr) 16px minmax(0,1fr) minmax(0,220px)" heads={[t('Gönderen'),'',t('Alan'),`>${t('Tutar')}`]}>
  {movements.map((item,index)=><li className="en-row" key={index}><span className="en-main"><Party address={item.from} names={names} end="from"/></span><Arrow/><span className="en-second"><Party address={item.to} names={names} end="to"/></span><b className="en-value"><MoveAmount movement={item}/></b></li>)}
</Rows>;

/** What each transaction did. On an address page that address is not a link to itself. */
export const TransactionRows=({txs,names,self,wallet,seen,time=true}:{txs:LiveTx[];names:Names;self?:string;wallet?:string;seen?:number|null;time?:boolean})=><Rows status cols={`18px ${time?'110px ':''}minmax(0,1fr) 160px 124px 32px`} heads={['',...(time?[t('Zaman')]:[]),t('Ne oldu'),t('Yöntem'),`>${t('Ücret')}`,'']}>
  {txs.map(tx=><li className={`en-row${tx.ok===false?' is-failed':''}`} key={tx.hash}><Result ok={tx.ok}/>{time&&<span className="en-second en-quiet">{shortTime(tx.timestamp)}</span>}
    <span className="en-main"><SentenceText sentence={describeTransaction(tx)} names={names} who={address=><AddressLink address={address} names={names} self={self}/>}/><Fresh block={tx.block} seen={seen}/></span>
    <span className={time?'en-wide':'en-second'}><span className="tl-tag">{tx.method||tx.selector||t(plainCall(tx))}</span></span><span className="en-value en-quiet"><Label>{t('Ücret')}</Label>{usdc(tx.fee)}</span><OpenTx hash={tx.hash} wallet={wallet}/></li>)}
</Rows>;

/** Calls that contracts made while a transaction ran. `own` = the page is the transaction itself. */
export const CallRows=({rows,self,own}:{rows:ExplorerRow[];self?:string;own?:boolean})=>{
  const names=partyNames(rows.flatMap(row=>[row.data.from,row.data.to,row.data.created_contract]));
  return <Rows cols={`${own?'':'110px '}90px minmax(0,1fr) 16px minmax(0,1fr) 130px${own?'':' 32px'}`} heads={[...(own?[]:[t('Zaman')]),t('Tür'),t('Çağıran'),'',t('Çağrılan'),'>USDC',...(own?[]:[''])]}>
    {rows.map(row=>{const to=row.to||addressIn(row.data.created_contract),failed=row.data.success===false||!!row.data.error;return <li className={`en-row${failed?' is-failed':''}`} key={row.id}>
      {!own&&<span className="en-wide en-quiet">{shortTime(row.timestamp)}</span>}<span className="en-wide"><span className="tl-tag">{String(row.data.type||'call')}</span></span>
      <span className="en-main">{row.from?<AddressLink address={row.from} names={names} self={self}/>:'—'}</span><Arrow/><span className="en-second">{to?<AddressLink address={to} names={names} self={self}/>:'—'}{failed&&<span className="tl-warn">{t('Başarısız')}</span>}{!own&&<PhoneTime value={row.timestamp}/>}</span>
      <span className="en-value en-quiet"><Label>USDC</Label>{row.raw&&row.raw!=='0'?usdc(row.raw).replace(' USDC',''):'–'}</span>{!own&&<OpenTx hash={row.hash}/>}</li>;})}
  </Rows>;
};

/** Records a contract wrote. Those after `seen` came since the reader last looked. */
export const EventRows=({rows,self,own,seen}:{rows:ExplorerRow[];self?:string;own?:boolean;seen?:number|null})=>{
  const names=partyNames(rows.flatMap(row=>[row.data.address,row.data.smart_contract]));
  return <Rows cols={own?'220px minmax(0,1fr) 110px':'110px minmax(0,1fr) 110px 32px'} heads={[own?t('Kontrat'):t('Zaman'),t('Olay'),'',...(own?[]:[''])]}>
    {rows.map(row=>{const address=row.address||addressIn(row.data.address),call=record(row.data.decoded).method_call;return <li className="en-row" key={row.id}>
      <span className={own?'en-main':'en-second en-quiet'}>{own?address?<AddressLink address={address} names={names} self={self}/>:'—':shortTime(row.timestamp||(typeof row.data.block_timestamp==='string'?row.data.block_timestamp:null))}</span>
      <span className={own?'en-second':'en-main'}>{typeof call==='string'&&call?call:t('Adı çözülemedi')}<Fresh block={row.block} seen={seen}/></span>
      <RawRecord value={row.data}/>{!own&&<OpenTx hash={row.hash}/>}</li>;})}
  </Rows>;
};

/** The states every list shares: reading, unread, empty, older pages, a page mark that ran out. */
export function PagedList<P extends {items:unknown[];nextCursor:string|null;fetchedAt:string;source?:string}>({pages,what,none,note,missing,children}:{pages:Pages<P>;what:string;none:ReactNode;/** What the loaded part is a part of. */note?:string;missing?:string;children(data:P):ReactNode}){
  const {data}=pages;
  if(!data)return pages.error?<Failed what={what} error={pages.error} missing={missing} onRetry={pages.retry}/>:<Waiting/>;
  return <>
    {data.items.length?children(data):<Empty>{data.nextCursor?t('Taranan kayıtlarda yok, daha eskilere bakabilirsin.'):none}</Empty>}
    {data.nextCursor&&<div className="en-more"><button type="button" className="tl-button" disabled={pages.busy||pages.loading} onClick={pages.expired?pages.restart:pages.more}>{pages.busy?t('Yükleniyor…'):pages.expired?t('Baştan oku'):t('Daha eskiler')}</button>
      <span role={pages.moreError?'alert':undefined}>{pages.expired?t('Devam işaretinin süresi doldu. Yüklü satırlar duruyor.'):pages.moreError?t('Daha eskiler okunamadı. Yeniden deneyebilirsin.'):note||t('Yüklenen: {0}',[whole(data.items.length)])}</span></div>}
    <SourceLine source={data.source} fetchedAt={data.fetchedAt} failed={!!pages.error}/>
  </>;
}
export type RowPages=Pages<ExplorerResult>;
