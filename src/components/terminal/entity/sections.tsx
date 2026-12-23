import {useState,type FormEvent} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {api} from '../../../api';
import type {ExplorerResult,ExplorerRow,LiveTx} from '../../../chain-explorer';
import {addressIn,longName,movementOf,partyNames,tokenOf} from '../../../entity-data';
import {addressUrl,nftUrl} from '../../../entity-routes';
import {record,safeEvidenceUrl} from '../../../explorer-presentation';
import {getLocale,t} from '../../../i18n/index';
import {toLiveTx} from '../../../live-history';
import type {RelatedProject} from '../../../project-onchain';
import {amountText,plainCall,tokenLabel} from '../../../tx-sentence';
import type {ArcContractProfile,ArcDeployment} from '../../../types';
import {NameWarning} from '../live/SentenceText';
import {BalanceBox} from './BalanceChart';
import {AddressLink,Box,RawRecord,type Names} from './frame';
import {price,shortTime,usdc,whole} from './format';
import {usePages,useRead,useRows,type Read} from './reads';
import {CallRows,EventRows,Fresh,Label,MoveAmount,OpenTx,PagedList,Party,PhoneTime,Result,Rows,TransactionRows,type RowPages} from './rows';
import {assetsQuery} from './transfers';

/** The sections that wallets, contracts and tokens have in common. */
export const readTransactions=(data:ExplorerResult):{txs:LiveTx[];names:Names}=>({txs:data.items.flatMap(row=>toLiveTx(row,{movements:{},covered:[]},data.methods||{})||[]),names:partyNames(data.items.flatMap(row=>[row.data.from,row.data.to,row.data.created_contract]))});

/** The list says only which contract was called: the source does not give the amounts with it. */
export function Transactions({address,seen}:{address:string;seen?:number|null}){
  const pages=useRows({kind:'transactions',address});
  return <PagedList pages={pages} what={t('İşlemler')} none={t('Bu adresin işlemi yok.')}>{data=>{const {txs,names}=readTransactions(data);return <><TransactionRows txs={txs} names={names} self={address} wallet={address} seen={seen}/><p className="en-scope">{t('Tutarlar Hareketler bölümünde ve işlemin kendi sayfasında yazar.')}</p></>;}}</PagedList>;
}
/** Who called a contract, and what for. */
export const Callers=({pages,seen}:{pages:RowPages;seen?:number|null})=><PagedList pages={pages} what={t('İşlemler')} none={t('Bu kontrata işlem gönderilmemiş.')}>{data=>{const {txs,names}=readTransactions(data);return <Rows status cols="18px 110px minmax(0,1fr) 170px 100px 124px 32px" heads={['',t('Zaman'),t('Çağıran'),t('Yöntem'),t('Blok'),`>${t('Ücret')}`,'']}>
  {txs.map(tx=><li className={`en-row${tx.ok===false?' is-failed':''}`} key={tx.hash}><Result ok={tx.ok}/><span className="en-wide en-quiet">{shortTime(tx.timestamp)}</span><span className="en-main"><AddressLink address={tx.from} names={names}/><Fresh block={tx.block} seen={seen}/></span><span className="en-second"><span className="tl-tag">{tx.method||tx.selector||t(plainCall(tx))}</span><PhoneTime value={tx.timestamp}/></span><span className="en-wide en-quiet">{whole(tx.block)}</span><span className="en-value en-quiet"><Label>{t('Ücret')}</Label>{usdc(tx.fee)}</span><OpenTx hash={tx.hash}/></li>)}
</Rows>;}}</PagedList>;

export function Assets({address,chart}:{address:string;/** Offers the balance history, where the page does not show it already. */chart?:boolean}){
  const pages=useRows(assetsQuery(address)),[drawn,setDrawn]=useState(false);
  return <>{chart&&(drawn?<BalanceBox address={address}/>:<div className="en-tools"><button type="button" className="tl-button" onClick={()=>setDrawn(true)}>{t('USDC bakiye geçmişini göster')}</button></div>)}
    <PagedList pages={pages} what={t('Varlıklar')} none={t('Bu adreste token yok.')}>{data=><><Rows cols="minmax(0,1fr) 220px 160px" heads={['Token',`>${t('Miktar')}`,`>${t('Birim fiyat')}`]}>
      {data.items.map(row=>{const token=tokenOf(row.data.token),name=token&&longName(token.token,row.data.token);return <li className="en-row" key={`${row.id}:${row.token}`}><span className="en-main">{token?<><Link className="en-token" to={addressUrl(token.token)} title={token.token}><b>{tokenLabel(token)}</b></Link><NameWarning movement={token}/>{name&&<small>{name}</small>}</>:'—'}</span>
        <b className="en-value">{row.raw===null?'—':token&&token.decimals!==null?amountText({raw:row.raw,decimals:token.decimals,symbol:''},getLocale()):<>— <small>{t('ondalığı bilinmiyor')}</small></>}</b><span className="en-second en-number en-quiet"><Label>{t('Birim fiyat')}</Label>{price(record(row.data.token).exchange_rate)||t('Fiyatı bilinmiyor')}</span></li>;})}
    </Rows><p className="en-scope">{t('Birim fiyatı kaynak bildirir. Fiyatı bilinmeyen tokenlar olabileceği için toplam değer yazmıyoruz.')}</p></>}</PagedList></>;
}

type NftView='nfts'|'nftCollections'|'ERC-721'|'ERC-1155';
export function Nfts({address}:{address:string}){
  const [view,setView]=useState<NftView>('nfts'),views:[NftView,string][]=[['nfts',t('Elindekiler')],['nftCollections',t('Koleksiyonlar')],['ERC-721',t('ERC-721 transferleri')],['ERC-1155',t('ERC-1155 transferleri')]];
  return <><div className="en-tools"><div className="tl-seg" role="group" aria-label={t('NFT listesi')}>{views.map(([key,label])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</div></div>
    {view==='nfts'?<HeldNfts key={view} address={address}/>:view==='nftCollections'?<Collections key={view} address={address}/>:<NftTransfers key={view} address={address} type={view}/>}</>;
}
function HeldNfts({address}:{address:string}){const pages=useRows({kind:'nfts',address});return <PagedList pages={pages} what="NFT" none={t('Bu adreste NFT yok.')}>{data=><NftRows rows={data.items}/>}</PagedList>;}
function NftTransfers({address,type}:{address:string;type:string}){const pages=useRows({kind:'transfers',address,type});return <PagedList pages={pages} what={t('NFT transferleri')} none={t('Bu adreste bu türden NFT transferi yok.')}>{data=><TokenTransferRows rows={data.items} self={address} wallet={address}/>}</PagedList>;}
/** NFTs by collection and number. A single one still opens in the older screen. */
export const NftRows=({rows,collection}:{rows:ExplorerRow[];/** All rows are of this collection. */collection?:string})=><Rows cols="minmax(0,1fr) minmax(0,1fr) 110px" heads={['NFT',collection?t('Sahibi'):t('Koleksiyon'),'']}>
  {rows.map((row,index)=>{const token=tokenOf(row.data.token),home=token?.token||row.token||collection,id=row.nftId,name=longName(home||'',row.data.metadata),owner=addressIn(row.data.owner);return <li className="en-row" key={`${row.id}:${index}`}>
    <span className="en-main">{home&&id!==null?<Link className="en-link" to={nftUrl(home,id)}>#{id.length>14?`${id.slice(0,6)}…${id.slice(-4)}`:id}</Link>:'—'}{name&&<small>{name}</small>}</span>
    <span className="en-second">{collection?owner?<AddressLink address={owner} names={partyNames([row.data.owner])}/>:'—':token?<><Link className="en-token" to={addressUrl(token.token)}>{tokenLabel(token)}</Link><NameWarning movement={token}/></>:'—'}</span><RawRecord value={row.data}/></li>;})}
</Rows>;
function Collections({address}:{address:string}){
  const pages=useRows({kind:'nftCollections',address});
  return <PagedList pages={pages} what={t('NFT koleksiyonları')} none={t('Bu adreste NFT koleksiyonu yok.')}>{data=><Rows cols="minmax(0,1fr) 120px 110px" heads={[t('Koleksiyon'),`>${t('Adet')}`,'']}>
    {data.items.map((row,index)=>{const token=tokenOf(row.data.token);return <li className="en-row" key={`${row.id}:${index}`}><span className="en-main">{token?<><Link className="en-link" to={addressUrl(token.token)}>{tokenLabel(token)}</Link><NameWarning movement={token}/></>:'—'}</span><b className="en-value"><Label>{t('Adet')}</Label>{whole(row.data.amount)}</b><RawRecord value={row.data}/></li>;})}
  </Rows>}</PagedList>;
}
export const TokenTransferRows=({rows,self,wallet,seen}:{rows:ExplorerRow[];/** The page's own address or token. */self:string;wallet?:string;seen?:number|null})=>{
  const names=partyNames(rows.flatMap(row=>[row.data.from,row.data.to]));
  return <Rows cols="110px minmax(0,1fr) 16px minmax(0,1fr) minmax(0,210px) 32px" heads={[t('Zaman'),t('Gönderen'),'',t('Alan'),`>${t('Tutar')}`,'']}>
    {rows.map((row,index)=>{const movement=movementOf(row.data),from=movement?.from||row.from,to=movement?.to||row.to;return <li className="en-row" key={`${row.id}:${index}`}><span className="en-wide en-quiet">{shortTime(row.timestamp)}</span><span className="en-main">{from?<Party address={from} names={names} self={self} end="from"/>:'—'}<Fresh block={row.block} seen={seen}/></span><span className="en-arrow" aria-hidden="true">→</span><span className="en-second">{to?<Party address={to} names={names} self={self} end="to"/>:'—'}<PhoneTime value={row.timestamp}/></span><b className="en-value">{movement?<MoveAmount movement={movement} self={self}/>:'—'}</b><OpenTx hash={row.hash} wallet={wallet}/></li>;})}
  </Rows>;
};

const DEPLOYED=50;
/** From our own scan, not from the explorer: it knows the blocks we have read and no others. */
export function Deployed({address}:{address:string}){
  const pages=usePages<{items:(ArcDeployment&{id:string})[];nextCursor:string|null;fetchedAt:string;source:string}>(`deployed:${address}`,async cursor=>{
    const offset=Number(cursor||0),rows=await api.arcDeployments({q:address,limit:DEPLOYED,offset});
    return {items:rows.filter(row=>row.deployerAddress.toLowerCase()===address).map(row=>({...row,id:row.contractAddress})),nextCursor:rows.length===DEPLOYED?String(offset+DEPLOYED):null,fetchedAt:new Date().toISOString(),source:'Çarpan'};
  });
  return <><PagedList pages={pages} what={t('Kurduğu kontratlar')} none={t('Taradığımız bloklarda bu adresin kurduğu kontrat yok.')}>{data=><Rows cols="110px minmax(0,1fr) 200px 100px 32px" heads={[t('Zaman'),t('Kontrat'),t('Nasıl kuruldu'),t('Blok'),'']}>
    {data.items.map(row=><li className="en-row" key={row.id}><span className="en-wide en-quiet">{shortTime(row.deployedAt)}</span><span className="en-main"><AddressLink address={row.contractAddress.toLowerCase()}/></span><span className="en-second">{row.deploymentKind==='trace'?t('Başka bir kontrat eliyle'):t('Doğrudan')}<PhoneTime value={row.deployedAt}/></span><span className="en-wide en-quiet">{whole(row.blockNumber)}</span><OpenTx hash={row.transactionHash} wallet={address}/></li>)}
  </Rows>}</PagedList><p className="en-scope">{t('Bu liste Çarpan’ın kendi taramasından gelir, tam geçmiş değildir.')}</p></>;
}
export function Internals({address}:{address:string}){const pages=useRows({kind:'internals',address});return <PagedList pages={pages} what={t('İç çağrılar')} none={t('Bu adresin geçtiği iç çağrı yok.')}>{data=><CallRows rows={data.items} self={address}/>}</PagedList>;}
export function Events({address,seen}:{address:string;seen?:number|null}){const pages=useRows({kind:'logs',address});return <PagedList pages={pages} what={t('Olaylar')} none={t('Bu adresin yazdığı olay yok.')}>{data=><EventRows rows={data.items} self={address} seen={seen}/>}</PagedList>;}

/** Projects that name this address in a source we checked. */
export function Projects({address,profile}:{address:string;/** Contracts also have the project of their profile, and can be proposed. */profile?:Read<ArcContractProfile>}){
  const read=useRead<RelatedProject[]>(`projects:${address}`,()=>api.relatedProjects(address)),linked=profile?.data?.linkedProject,rows=read.data||[],extra=linked&&!rows.some(row=>row.id===linked.id)?linked:null;
  if(!rows.length&&!extra){
    if(read.error)return <Box title={t('İlişkili projeler')}><p className="en-note">{t('Proje bağlantıları şu anda okunamadı.')} <button type="button" className="tl-button" onClick={read.retry}>{t('Yeniden dene')}</button></p></Box>;
    return profile&&read.data&&profile.data?<Box title={t('Proje')}><p className="en-note">{t('Bu adres için kaynağı incelenmiş bir proje kaydı yok.')}</p><Link className="tl-button" to="/projects">{t('Proje öner')}</Link></Box>:null;
  }
  return <Box title={t('İlişkili projeler')}><ul className="en-projects">{rows.map(row=>{const source=safeEvidenceUrl(row.sourceUrl);return <li key={`${row.id}:${row.label}`}><Link className="en-link" to={`/ecosystem/${row.id}`}>{row.name}</Link> <span>{row.label}</span><p className="en-note">{row.sourceNote} {source&&<a className="en-link" href={source} target="_blank" rel="noopener noreferrer">{t('Kaynağı aç')}</a>}</p></li>;})}
    {extra&&<li><Link className="en-link" to={`/ecosystem/${extra.id}`}>{extra.name}</Link><p className="en-note">{t('Çarpan’ın proje listesinden, {0}',[extra.officialDomain])}</p></li>}</ul></Box>;
}

/** Opens one NFT by its number; 0 is a number too. */
export function NftFinder({token}:{token:string}){
  const navigate=useNavigate(),[id,setId]=useState(''),[error,setError]=useState(false);
  const open=(event:FormEvent)=>{event.preventDefault();const value=id.trim();if(/^(0|[1-9]\d{0,77})$/.test(value))navigate(nftUrl(token,value));else setError(true);};
  return <form className="tl-alert en-filter" noValidate onSubmit={open}><label>{t('NFT kimliği')}<input inputMode="numeric" value={id} onChange={event=>{setId(event.target.value);setError(false);}}/></label><button type="submit" className="tl-button">{t('Aç')}</button>{error&&<p role="alert" className="tl-bad">{t('NFT kimliği yalnız rakamdan oluşur.')}</p>}</form>;
}
