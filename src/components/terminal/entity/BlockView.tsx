import {Fragment,useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../../api';
import type {BlockAround} from '../../../chain-explorer';
import {addressIn,partyNames} from '../../../entity-data';
import {blockUrl} from '../../../entity-routes';
import {getLocale,t} from '../../../i18n/index';
import {toLiveTx} from '../../../live-history';
import {formatPercent} from '../../../number-format';
import {shortAddress} from '../../../tx-sentence';
import {AddressLink,Box,Empty,Facts,Failed,Head,RawRecord,RefreshButton,SourceLine,Strip,Waiting} from './frame';
import {clock,fullTime,usdc,whole} from './format';
import {useContextRefresh,useData,useRead,useRows} from './reads';
import {CallRows,PagedList,TransactionRows} from './rows';
import {EntityTabs} from './tabs';

export function BlockView({block}:{block:string}){
  const answer=useData({kind:'block',block}),refresh=useContextRefresh(),detail=answer.data?.detail,height=Number(detail?.height),number=detail&&Number.isSafeInteger(height)?height:null;
  const near=useRead(number===null?null:`around:${number}`,()=>api.blockAround(number!));
  if(!detail||number===null)return <><Head kind={t('Blok')} title={/^\d+$/.test(block)?whole(block):shortAddress(block)} id={block.startsWith('0x')?block:null} explorer={`block/${block}`}/>
    {answer.error?<Failed what={t('Blok')} error={answer.error} missing={t('Bu blok bulunamadı. Numarayı kontrol et, ya da blok henüz üretilmemiş olabilir.')} onRetry={answer.retry}/>:answer.loading?<Waiting lines={8}/>:<Empty>{t('Kaynağın yanıtı bu bloğu anlatmaya yetmiyor.')}</Empty>}</>;
  const hash=typeof detail.hash==='string'?detail.hash:'',parent=typeof detail.parent_hash==='string'?detail.parent_hash:'',miner=addressIn(detail.miner),count=detail.transactions_count,inner=detail.internal_transactions_count,filled=detail.gas_used_percentage,text=(value:unknown)=>typeof value==='string'?value:null;
  const last=near.data?.head!==null&&near.data?.head!==undefined&&number>=near.data.head;
  return <>
    <Head kind={t('Blok')} title={whole(number)} id={hash} explorer={`block/${number}`} actions={<div className="tl-buttons">
      {number>0&&<Link className="tl-button" to={blockUrl(number-1)}>{t('Önceki blok')}</Link>}{!last&&<Link className="tl-button" to={blockUrl(number+1)}>{t('Sonraki blok')}</Link>}<RefreshButton onClick={refresh} busy={answer.loading}/></div>}/>
    <Strip facts={[[t('Zaman'),fullTime(text(detail.timestamp))],[t('İşlem'),whole(count)],[t('Gas doluluğu'),typeof filled==='number'?formatPercent(filled,getLocale()):'—'],[t('Toplam ücret'),usdc(text(detail.transaction_fees))]]}/>
    {near.data?<Rail blocks={near.data.blocks} current={number}/>:near.error?<p className="tl-note" role="status">{t('Komşu bloklar okunamadı')} <button type="button" onClick={near.retry}>{t('Yeniden dene')}</button></p>:<div className="en-rail is-waiting"/>}
    <div className="en-core"><div><EntityTabs label={t('Bloğun bölümleri')} tabs={[
      {key:'transactions',label:t('İşlemler'),count:typeof count==='number'?whole(count):null,body:()=><Transactions block={block} number={number} movements={near.data?.movements??null}/>},
      {key:'internals',label:t('İç çağrılar'),count:typeof inner==='number'?whole(inner):null,body:()=><Calls block={block}/>},
    ]}/></div><aside><Box title={t('Künye')}><Facts facts={[
      [t('Üreten'),miner?<AddressLink key="miner" address={miner} names={partyNames([detail.miner])}/>:'—'],
      ['Gas',`${whole(detail.gas_used)} / ${whole(detail.gas_limit)}`],[t('Yakılan'),usdc(text(detail.burnt_fees))],[t('Blok üretene'),usdc(text(detail.priority_fee))],
      [t('Boyut'),typeof detail.size==='number'?t('{0} bayt',[whole(detail.size)]):'—'],
      [t('Önceki hash'),parent&&number>0?<Link key="parent" className="en-link" to={blockUrl(parent)} title={parent}>{shortAddress(parent)}</Link>:'—']]}/></Box></aside></div>
    <RawRecord value={detail}/>
    <SourceLine source={answer.data!.source} fetchedAt={answer.data!.fetchedAt} failed={!!answer.error}/>
  </>;
}

const SQUARES=12;
/** The same drawing as on the live screen: a box for each block, a square for each transaction, a fill for the gas. */
function Rail({blocks,current}:{blocks:BlockAround['blocks'];current:number}){
  const rail=useRef<HTMLElement>(null),fullest=Math.max(.01,...blocks.map(block=>block.gasPercent||0));
  useEffect(()=>{const row=rail.current,own=row?.querySelector<HTMLElement>('[aria-current]');if(row&&own)row.scrollLeft=own.offsetLeft-row.clientWidth/2+own.offsetWidth/2;},[current,blocks]);
  return <nav className="en-rail" ref={rail} aria-label={t('Komşu bloklar')}>{blocks.map((block,index)=><Fragment key={block.number}>{index>0&&<span className="tl-link" aria-hidden="true"/>}
    <Link className="en-block" to={blockUrl(block.number)} aria-current={block.number===current?'page':undefined} aria-label={t('Blok {0}, {1} işlem',[whole(block.number),block.count])} title={`${whole(block.number)}\n${clock(block.timestamp)}`}>
      {!!block.gasPercent&&<i className="tl-fill" style={{height:`${Math.max(3,block.gasPercent/fullest*42)}%`}}/>}<b>{String(block.number).slice(-3)}</b>
      <span>{Array.from({length:Math.min(SQUARES,block.count)},(_,square)=><i key={square} className="tl-sq"/>)}{block.count>SQUARES&&<small>+{block.count-SQUARES}</small>}</span></Link></Fragment>)}</nav>;
}

function Transactions({block,number,movements}:{block:string;number:number;movements:BlockAround['movements']}){
  const pages=useRows({kind:'blockTransactions',block});
  return <PagedList pages={pages} what={t('Bloğun işlemleri')} none={t('Bu blokta işlem yok.')}>{data=>{
    const known={movements:movements||{},covered:movements?[{from:number,to:number}]:[]},txs=data.items.flatMap(row=>toLiveTx({...row,block:row.block??number},known,data.methods||{})||[]);
    return <TransactionRows txs={txs} names={partyNames(data.items.flatMap(row=>[row.data.from,row.data.to,row.data.created_contract]))} time={false}/>;
  }}</PagedList>;
}
function Calls({block}:{block:string}){const pages=useRows({kind:'blockInternals',block});return <PagedList pages={pages} what={t('İç çağrılar')} none={t('Bu blokta iç çağrı yok.')}>{data=><CallRows rows={data.items}/>}</PagedList>;}
